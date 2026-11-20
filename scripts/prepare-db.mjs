import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import pg from 'pg';
import { hashPassword } from '../dist/server/services/auth.js';
import { applyAuditedMigration, auditDefaultsMigration } from './audited-migration.mjs';

// The tested closure installed the view-only 011 before the separate 010
// bootstrap existed on that branch. Only that exact pair may be reconciled.
const closureProjection='011_admin_master_audit_details.sql';
const closureChecksums={
  [auditDefaultsMigration]:'6f8ba5cda04a6f989ce4a72d00e4a89de5acb49bd070546af0d08ca3dc5bf9e3',
  [closureProjection]:'5886d99d8c50f73c10786ce19103cf44fac600faaaa814200ad192cbd171429c',
};

export const staffFixtures = [
  ['reception.one', 'MAIN', 'REC01', 'Demo Reception One', 'OP Receptionist', 'registration'],
  ['reception.two', 'MAIN', 'REC02', 'Demo Reception Two', 'OP Receptionist', 'registration'],
  ['queue.viewer', 'MAIN', 'VIEW01', 'Demo Queue Viewer', 'Queue Observer', 'queue-observer'],
  ['branch.reception', 'BRANCH', 'REC01', 'Demo Branch Reception', 'OP Receptionist', 'registration'],
  ['master.viewer', 'MAIN', 'ADM01', 'Demo Master Reviewer', 'Hospital Administrator', 'master-reviewer'],
  ['it.admin', 'MAIN', 'IT01', 'Demo IT Admin', 'IT Administrator', 'it-admin'],
  ['it.reviewer', 'MAIN', 'IT02', 'Demo IT Reviewer', 'IT Administrator', 'it-admin'],
  ['branch.it', 'BRANCH', 'IT01', 'Demo Branch IT', 'IT Administrator', 'it-admin'],
];

export async function migrate(client, verify = async () => {}, {
  directory = new URL('../db/migrations/', import.meta.url),
} = {}) {
  await client.query("SELECT pg_advisory_lock(hashtext('lifehis:migrations'))");
  try {
    await client.query(`CREATE TABLE IF NOT EXISTS public.his_migrations (
      filename text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now()
    )`);
    const files=(await readdir(directory)).filter(x=>x.endsWith('.sql')).sort();
    const migrations=new Map(await Promise.all(files.map(async filename=>{
      const sql = await readFile(new URL(filename, directory), 'utf8');
      return [filename,{sql,checksum:createHash('sha256').update(sql).digest('hex')}];
    })));
    const {rows}=await client.query('SELECT filename,checksum FROM public.his_migrations ORDER BY filename');
    for (const row of rows) {
      if(migrations.get(row.filename)?.checksum!==row.checksum) throw new Error('Missing or mismatched applied migration: '+row.filename);
      migrations.delete(row.filename);
    }
    const latest=rows.at(-1);
    const pendingEarlier=[...migrations.keys()].filter(filename=>latest && filename<latest.filename);
    const reconcilesClosure=pendingEarlier.length===1 && pendingEarlier[0]===auditDefaultsMigration &&
      latest.filename===closureProjection && latest.checksum===closureChecksums[closureProjection] &&
      migrations.get(auditDefaultsMigration)?.checksum===closureChecksums[auditDefaultsMigration];
    if(pendingEarlier.length && !reconcilesClosure) throw new Error('Out-of-order migrations: '+pendingEarlier.join(', '));
    for (const [filename,{sql,checksum}] of migrations) {
      await client.query('BEGIN');
      try {
        await verify(client, filename, 'before');
        if (filename > auditDefaultsMigration) await applyAuditedMigration(client,filename,sql);
        else await client.query(sql);
        await verify(client, filename, 'after');
        await client.query('INSERT INTO public.his_migrations(filename, checksum) VALUES ($1, $2)', [filename, checksum]);
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      }
    }
  } finally {
    await client.query("SELECT pg_advisory_unlock(hashtext('lifehis:migrations'))");
  }
}

export async function seed(client, passwords, referenceParity = false, {initialAccounts, finalize} = {}) {
  const accounts = initialAccounts ?? await Promise.all(staffFixtures.map(async ([alias,site,id,name,designation,role]) => {
    const login=alias+'@lifehis.test';
    const password = passwords[login];
    if (typeof password !== 'string' || password.length < 18 || password.length > 256) throw new Error('Generated synthetic passwords are required.');
    return {site,id,name,designation,role,login,passwordHash:await hashPassword(password)};
  }));
  await client.query('BEGIN');
  try {
    if(initialAccounts) await client.query("SET LOCAL lifehis.single_site_fixtures = 'on'");
    await client.query(await readFile(new URL('../db/seed.sql', import.meta.url), 'utf8'));
    if(!initialAccounts) await client.query(await readFile(new URL('../db/synthetic-patients.sql', import.meta.url), 'utf8'));
    await client.query(await readFile(new URL('../db/scheduling-fixtures.sql', import.meta.url), 'utf8'));
    await client.query(await readFile(new URL('../db/administration-fixtures.sql', import.meta.url), 'utf8'));
    if (referenceParity) await client.query(await readFile(new URL('../db/reference-admin-fixtures.sql',import.meta.url),'utf8'));
    for (const {site,id,name,designation,role,login,passwordHash} of accounts) {
      await client.query('INSERT INTO his.employees(facility_id,id,display_name,designation) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING', [site,id,name,designation]);
      await client.query('INSERT INTO his.employee_roles(facility_id,employee_id,role_id) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [site,id,role]);
      await client.query('INSERT INTO his.staff_identities(facility_id,employee_id,login,password_hash) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING', [site,id,login,passwordHash]);
    }
    await finalize?.(client);
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  }
}

export async function provisionRuntime(client, databaseUrl) {
  const password = decodeURIComponent(new URL(databaseUrl).password);
  if (!/^[A-Za-z0-9_-]{24,100}$/.test(password)) throw new Error('Use a generated base64url runtime password.');
  const quoted = (await client.query('SELECT quote_literal($1) AS literal', [password])).rows[0].literal;
  const exists = (await client.query("SELECT 1 FROM pg_roles WHERE rolname = 'lifehis_app'")).rowCount === 1;
  if (!exists) await client.query('CREATE ROLE lifehis_app LOGIN IN ROLE his_runtime PASSWORD ' + quoted);
}

export async function prepare(bootstrapUrl, runtimeUrl, passwords, referenceParity = false) {
  for (const url of [bootstrapUrl, runtimeUrl]) {
    if (!['127.0.0.1', 'localhost', '[::1]'].includes(new URL(url).hostname)) throw new Error('Local database required.');
  }
  if (new URL(runtimeUrl).username !== 'lifehis_app') throw new Error('Runtime login must be lifehis_app.');
  const client = new pg.Client({connectionString: bootstrapUrl});
  await client.connect();
  try {
    await migrate(client);
    await provisionRuntime(client, runtimeUrl);
    await seed(client, passwords, referenceParity);
  } finally { await client.end(); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { HIS_SYNTHETIC_ONLY, HIS_BOOTSTRAP_DATABASE_URL, DATABASE_URL, HIS_STAFF_SECRETS_FILE } = process.env;
  if (HIS_SYNTHETIC_ONLY !== '1' || !HIS_BOOTSTRAP_DATABASE_URL || !DATABASE_URL || !HIS_STAFF_SECRETS_FILE) {
    throw new Error('Explicit local bootstrap/runtime URLs, synthetic-only flag and generated staff secrets file are required.');
  }
  await prepare(HIS_BOOTSTRAP_DATABASE_URL, DATABASE_URL, JSON.parse(await readFile(HIS_STAFF_SECRETS_FILE, 'utf8')));
  console.log('Local schema and synthetic staff prepared.');
}
