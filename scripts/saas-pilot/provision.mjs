import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { migrate, seed, staffFixtures } from '../prepare-db.mjs';
import { auditTables } from '../audit-table.mjs';
import { auditPasses } from '../audit-policy.mjs';

export const ident=value=>{
  if(!/^[a-z][a-z0-9_]{0,62}$/.test(value)) throw new Error('Invalid synthetic database identifier.');
  return '"'+value+'"';
};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const migrationDir=new URL('../../db/migrations/',import.meta.url);

export async function validateSchema(db) {
  const filenames=(await readdir(migrationDir)).filter(name=>name.endsWith('.sql')).sort();
  const expected=await Promise.all(filenames.map(async filename=>({
    filename,checksum:createHash('sha256').update(await readFile(new URL(filename,migrationDir))).digest('hex'),
  })));
  const {rows}=await db.query('SELECT filename,checksum FROM public.his_migrations ORDER BY filename');
  assert.deepEqual(rows,expected,'Migration ledger does not match the approved files.');
  const audit=await auditTables(db);
  if(!audit.length || audit.some(table=>!auditPasses(table))) throw new Error('Audit validation failed.');
  return {migrationCount:rows.length,latest:rows.at(-1).filename,auditedTables:audit.filter(table=>table.status==='ok').length};
}

export async function validateRuntime(connect,{id,database,principal,secret,ready}) {
  const runtime=await connect(database,{user:principal,password:secret});
  try {
    const {rows:[marker]}=await runtime.query(`SELECT current_database() AS database, current_user AS principal,
      customer_id,ready,current_setting('is_superuser')::boolean AS privileged
      FROM public.lifehis_customer_identity WHERE singleton`);
    assert.deepEqual(marker,{database,principal,customer_id:id,ready:ready,privileged:false});
    const {rows:[grants]}=await runtime.query(`SELECT
      has_table_privilege(current_user,'his.z_departments','UPDATE,INSERT,DELETE,TRUNCATE') AS can_rewrite,
      has_table_privilege(current_user,'public.lifehis_customer_identity','UPDATE,INSERT,DELETE,TRUNCATE') AS can_change_identity,
      has_schema_privilege(current_user,'his','CREATE') AS can_create,
      EXISTS(SELECT FROM pg_database WHERE datallowconn AND datname<>current_database()
        AND has_database_privilege(current_user,oid,'CONNECT')) AS can_connect_elsewhere`);
    assert.deepEqual(grants,{can_rewrite:false,can_change_identity:false,can_create:false,can_connect_elsewhere:false});
  } finally { await runtime.end(); }
}

export function makeProvisioner(lab) {
  const {admin,connect,connectionString}=lab;
  // Serialize calls on this administrative session so its advisory lock is meaningful.
  let queue=Promise.resolve();
  async function provision(customer) {
    await lab.verify();
    const {id,database,principal,secret,staffPasswords,hospitalName}=customer;
    const owner=database+'_owner';
    if(!uuid.test(id) || !database.startsWith('pilot_') || !principal.startsWith('pilot_') ||
      !/^[A-Za-z0-9_-]{32}$/.test(secret)) throw new Error('Expected an explicit synthetic customer specification.');
    const dbName=ident(database), login=ident(principal), ownerRole=ident(owner);
    let phase='lookup';
    await admin.query("SELECT pg_advisory_lock(hashtext('lifehis:synthetic-pilot'))");
    try {
      const {rows:[existing]}=await admin.query('SELECT 1 FROM pg_database WHERE datname=$1',[database]);
      let db;
      try {
        if(!existing) {
          const roles=await admin.query('SELECT 1 FROM pg_roles WHERE rolname=ANY($1)',[[owner,principal]]);
          if(roles.rowCount) throw new Error('PARTIAL_PROVISIONING: roles exist without a database.');
          phase='create';
          await admin.query(`CREATE ROLE ${ownerRole} NOLOGIN`);
          await admin.query(`CREATE ROLE ${login} LOGIN IN ROLE his_runtime PASSWORD '${secret}'`);
          await admin.query(`CREATE DATABASE ${dbName} OWNER ${ownerRole} TEMPLATE template0 ALLOW_CONNECTIONS false`);
          await admin.query(`REVOKE ALL ON DATABASE ${dbName} FROM PUBLIC; ALTER DATABASE ${dbName} ALLOW_CONNECTIONS true`);
          db=await connect(database);
          await db.query(`SET ROLE ${ownerRole}`);
          await db.query(`REVOKE ALL ON SCHEMA public FROM PUBLIC;
            CREATE TABLE public.lifehis_customer_identity (
              singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton), customer_id uuid UNIQUE NOT NULL,
              ready boolean NOT NULL DEFAULT false
            )`);
          await db.query('INSERT INTO public.lifehis_customer_identity(customer_id) VALUES ($1)',[id]);
          phase='migrate';
          await migrate(db);
          phase='fixtures';
          await seed(db,staffPasswords,true);
          // Test-only login aliases keep the same staff IDs and facility code in both databases.
          for(const [alias] of staffFixtures) {
            await db.query('UPDATE his.staff_identities SET login=$1 WHERE login=$2',
              [alias+'@'+customer.slug+'.pilot.test',alias+'@lifehis.test']);
          }
          await db.query("UPDATE his.facilities SET name=$1 WHERE id='MAIN'",[hospitalName]);
          await db.query("INSERT INTO his.hospital_settings(facility_id,display_name) VALUES ('MAIN',$1)",[hospitalName+' Report']);
          await db.query(`INSERT INTO his.patients(id, facility_id,uhid,first_name,last_name,mobile,age_years,age_as_of,sex,category)
            VALUES ('e0000000-0000-4000-8000-000000000001','MAIN','LH-00-91000',$1,'Synthetic','0000000002',30,'2026-01-01','Other','General')`,
            [hospitalName]);
        } else {
          db=await connect(database);
          const {rows:[marker]}=await db.query("SELECT to_regclass('public.lifehis_customer_identity') AS name");
          if(!marker.name) throw new Error('PARTIAL_PROVISIONING: identity table is absent.');
          const {rows:[identity]}=await db.query('SELECT customer_id,ready FROM public.lifehis_customer_identity WHERE singleton');
          if(identity?.customer_id!==id || !identity.ready) throw new Error('PARTIAL_PROVISIONING: identity does not match a ready customer.');
          await db.query(`SET ROLE ${ownerRole}`);
        }
        phase='validate';
        const versions=await validateSchema(db);
        if(!existing) {
          await db.query(`GRANT USAGE ON SCHEMA public TO ${login};
            GRANT SELECT ON public.lifehis_customer_identity TO ${login}`);
          await admin.query(`GRANT CONNECT ON DATABASE ${dbName} TO ${login}`);
        }
        phase='runtime-check';
        await validateRuntime(connect,{id,database,principal,secret,ready:!!existing});
        if(!existing) await db.query('UPDATE public.lifehis_customer_identity SET ready=true');
        return {route:{id,database,principal,enabled:true,connectionString:connectionString(database,principal,secret)},versions,
          action:existing?'verified-existing':'created'};
      } finally { await db?.end(); }
    } catch(error) {
      if(error.message.startsWith('PARTIAL_PROVISIONING')) throw error;
      throw new Error('Synthetic customer provisioning failed during '+phase+'. No database was reset.');
    } finally { await admin.query("SELECT pg_advisory_unlock(hashtext('lifehis:synthetic-pilot'))"); }
  }
  return customer=>{
    const result=queue.then(()=>provision(customer));
    queue=result.catch(()=>{});
    return result;
  };
}
