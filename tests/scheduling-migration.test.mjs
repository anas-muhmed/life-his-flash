import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cp, mkdtemp, readFile, rm, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import test from 'node:test';
import pg from 'pg';
import { startLocal } from '../scripts/local-runtime.mjs';
import { migrate } from '../scripts/prepare-db.mjs';

test('upgrades preserve OP data and audit history, and migration 006 rolls back on an unexpected dependency', {timeout:60_000}, async t=>{
  const run=await startLocal();
  t.after(()=>run.stop());
  await run.admin.query('CREATE DATABASE slice1_upgrade');
  const client=new pg.Client({host:run.admin.host,port:run.admin.port,user:run.admin.user,
    password:run.admin.password,database:'slice1_upgrade'});
  await client.connect();
  try {
    await client.query(`CREATE TABLE public.his_migrations
      (filename text PRIMARY KEY,checksum text NOT NULL,applied_at timestamptz NOT NULL DEFAULT now())`);
    for (const name of ['001_foundation.sql','002_mobile_lookup.sql']) {
      const sql=await readFile(new URL('../db/migrations/'+name,import.meta.url),'utf8');
      await client.query(sql);
      await client.query('INSERT INTO public.his_migrations(filename,checksum) VALUES ($1,$2)',
        [name,createHash('sha256').update(sql).digest('hex')]);
    }
    await client.query(await readFile(new URL('../db/seed.sql',import.meta.url),'utf8'));
    await client.query(await readFile(new URL('../db/synthetic-patients.sql',import.meta.url),'utf8'));
    await client.query(`
      WITH new_encounters AS (
        INSERT INTO his.encounters(facility_id,patient_id,department_id,consultant_id,service_day,opened_by)
        SELECT 'MAIN',id,'D02','DR01',DATE '2026-01-05','DR01' FROM his.patients WHERE facility_id='MAIN' RETURNING id
      ), new_visits AS (
        INSERT INTO his.op_visits(facility_id,encounter_id,service_day,visit_mode)
        SELECT 'MAIN',id,DATE '2026-01-05','Walk-in' FROM new_encounters ORDER BY id RETURNING id
      ), numbered AS (
        SELECT id,row_number() OVER(ORDER BY id) n FROM new_visits
      )
      INSERT INTO his.op_tokens(facility_id,visit_id,service_day,code,issued_at)
      SELECT 'MAIN',id,DATE '2026-01-05','CAR-'||n,
        TIMESTAMPTZ '2026-01-05 09:00:00+05:30' + n * interval '1 minute' FROM numbered ORDER BY n DESC
    `);
    const tokenColumns='id,visit_id,status,code,issued_at';
    const oldRows=(await client.query('SELECT '+tokenColumns+' FROM his.op_tokens ORDER BY issued_at')).rows;
    const index=() => client.query("SELECT pg_get_indexdef('his.patients_mobile_lookup_idx'::regclass) AS def");
    const oldIndex=(await index()).rows;
    const departments=() => client.query('SELECT facility_id,id,name,token_prefix,active FROM his.departments ORDER BY facility_id,id');
    const oldDepartments=(await departments()).rows;
    await assert.rejects(migrate(client,async(db,filename,phase)=>{
      if(filename==='005_department_master.sql' && phase==='after'){
        await db.query('CREATE TABLE audit.unexpected_extension (id integer)');
      }
    }),{code:'2BP01'});
    const legacyHistory=(await client.query('SELECT * FROM audit.z_departments ORDER BY event_id')).rows;
    assert.ok(legacyHistory.length>0);
    assert.equal((await client.query("SELECT to_regclass('his.z_departments') AS moved")).rows[0].moved,null);
    assert.equal((await client.query("SELECT count(*)::int n FROM public.his_migrations WHERE filename LIKE '006%'")).rows[0].n,0);
    await client.query('DROP TABLE audit.unexpected_extension');
    await migrate(client);
    await migrate(client);
    assert.deepEqual((await client.query('SELECT * FROM his.z_departments ORDER BY event_id')).rows,legacyHistory);
    const installed=(await client.query('SELECT filename FROM public.his_migrations ORDER BY filename')).rows.map(x=>x.filename);
    assert.deepEqual(installed,['001_foundation.sql','002_mobile_lookup.sql','003_op_scheduling.sql','004_administration_audit.sql','005_department_master.sql','006_single_his_audit_schema.sql','007_audit_provisioning.sql','008_admin_roles_and_audit_feed.sql','009_admin_configuration.sql','010_audit_defaults.sql','011_admin_master_audit_details.sql','012_account_groups.sql','013_account_ledgers.sql','014_it_admin_workflows.sql','015_accounts_v18_parity.sql','016_administration_groups.sql','017_billing_group_v18_hierarchy.sql','018_services_tariff_master.sql']);
    assert.deepEqual((await client.query('SELECT '+tokenColumns+' FROM his.op_tokens ORDER BY queue_position')).rows,oldRows);
    assert.deepEqual((await index()).rows,oldIndex);
    assert.deepEqual((await departments()).rows,oldDepartments);
    assert.deepEqual((await client.query('SELECT queue_position,revision FROM his.op_tokens ORDER BY queue_position')).rows,
      [{queue_position:'1',revision:0},{queue_position:'2',revision:0}]);
    assert.equal((await client.query('SELECT count(*)::int n FROM his.encounters WHERE appointment_id IS NOT NULL')).rows[0].n,0);
    const unknown=(await client.query('SELECT created_user,created_ip,updated_at FROM his.op_tokens')).rows;
    assert.deepEqual(unknown,[{created_user:null,created_ip:null,updated_at:null},{created_user:null,created_ip:null,updated_at:null}]);
    assert.equal((await client.query('SELECT count(*)::int n FROM his.z_op_tokens')).rows[0].n,0);
    assert.equal((await client.query("SELECT nextval('his.op_queue_order') AS n")).rows[0].n,'3');
  } finally { await client.end(); }
});

test('the 58d6684 migration ledger can add 010 without rewriting installed 011 or history', {timeout:60_000}, async t=>{
  const run=await startLocal();
  t.after(()=>run.stop());
  const copy=await mkdtemp(join(tmpdir(),'lifehis-closure-ledger-'));
  t.after(()=>rm(copy,{recursive:true,force:true}));
  const source=new URL('../db/migrations/',import.meta.url);
  const directory=pathToFileURL(copy+'/');
  const defaults='010_audit_defaults.sql', projection='011_admin_master_audit_details.sql';
  await cp(source,directory,{recursive:true});
  for(const filename of [defaults,projection,'012_account_groups.sql','013_account_ledgers.sql','014_it_admin_workflows.sql','015_accounts_v18_parity.sql','016_administration_groups.sql','017_billing_group_v18_hierarchy.sql','018_services_tariff_master.sql']) await unlink(new URL(filename,directory));
  await run.admin.query('CREATE DATABASE closure_compatibility');
  const db=new pg.Client({host:run.admin.host,port:run.admin.port,user:run.admin.user,
    password:run.admin.password,database:'closure_compatibility'});
  await db.connect();
  try {
    await migrate(db,undefined,{directory});
    const sql=await readFile(new URL(projection,source),'utf8');
    await db.query('BEGIN');
    await db.query(sql);
    await db.query('INSERT INTO public.his_migrations(filename,checksum) VALUES ($1,$2)',[
      projection,createHash('sha256').update(sql).digest('hex')]);
    await db.query('COMMIT');
    await db.query(`INSERT INTO his.facilities(id,name,time_zone) VALUES ('MAIN','Synthetic Compatibility','Asia/Kolkata');
      INSERT INTO his.service_centers(facility_id,code,name,type,location)
      VALUES('MAIN','SC-TEST','Compatibility Center','Diagnostic','Ground');
      UPDATE his.service_centers SET location='First' WHERE code='SC-TEST'`);
    const history=async()=> (await db.query('SELECT * FROM his.z_service_centers ORDER BY event_id')).rows;
    const feed=async()=> (await db.query(`SELECT prior,after FROM his.admin_audit_feed
      WHERE source_table='his.service_centers' ORDER BY event_id`)).rows;
    const ledger=async()=> (await db.query(`SELECT filename,checksum,applied_at::text FROM public.his_migrations
      ORDER BY applied_at,filename`)).rows;
    const before=await history(),view=await feed(),installed=await ledger();
    assert.equal(view[1].prior.location,'Ground');
    assert.equal(view[1].after.location,'First');

    await cp(new URL(defaults,source),new URL(defaults,directory));
    await writeFile(new URL(projection,directory),sql+'\n-- changed applied SQL');
    const apply=()=>migrate(db,undefined,{directory});
    await assert.rejects(apply(),/mismatched applied migration.*011/);
    assert.deepEqual(await ledger(),installed);

    await writeFile(new URL(projection,directory),sql);
    await apply();
    const reconciled=await ledger();
    assert.equal(reconciled.at(-1).filename,defaults);
    assert.deepEqual(reconciled.slice(0,-1),installed);
    await apply();
    assert.deepEqual(await ledger(),reconciled);
    assert.deepEqual(await history(),before);
    assert.deepEqual(await feed(),view);

    const retroactive='009_unapproved_backfill.sql';
    await writeFile(new URL(retroactive,directory),'CREATE TABLE his.unapproved_backfill(id integer PRIMARY KEY);');
    await assert.rejects(apply(),/Out-of-order migrations/);
    assert.equal((await db.query("SELECT to_regclass('his.unapproved_backfill') AS name")).rows[0].name,null);
    assert.deepEqual(await ledger(),reconciled);
  } finally {await db.end();}
});
