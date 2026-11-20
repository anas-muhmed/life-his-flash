import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { hashPassword } from '../../dist/server/services/auth.js';
import { managedProvisioner } from './provision.mjs';

export async function prepareControl(lab,credentials) {
  await lab.verify();
  assert.match(credentials.runtime,/^[A-Za-z0-9_-]{32}$/);
  const db=lab.admin;
  const filename='001_onboarding.sql';
  const sql=await readFile(new URL('../../db/company/'+filename,import.meta.url),'utf8');
  const checksum=createHash('sha256').update(sql).digest('hex');
  await db.query('BEGIN');
  try {
    await db.query("SELECT pg_advisory_xact_lock(hashtext('lifehis:company-bootstrap'))");
    if(!(await db.query("SELECT 1 FROM pg_roles WHERE rolname='company_app'")).rowCount) {
      await db.query("CREATE ROLE company_app LOGIN PASSWORD '"+credentials.runtime+"'; GRANT CONNECT ON DATABASE postgres TO company_app");
    }
    await db.query('CREATE TABLE IF NOT EXISTS public.lifehis_company_migrations(filename text PRIMARY KEY,checksum text NOT NULL)');
    const {rows}=await db.query('SELECT filename,checksum FROM public.lifehis_company_migrations');
    if(rows.length) assert.deepEqual(rows,[{filename,checksum}],'Unexpected company migration ledger');
    else {
      await db.query(sql);
      await db.query('INSERT INTO public.lifehis_company_migrations VALUES ($1,$2)',[filename,checksum]);
    }
    const {rows:[operator]}=await db.query('SELECT id FROM company.operators WHERE login=$1',[credentials.login]);
    if(!operator) {
      await db.query("INSERT INTO company.operators(login,name,password_hash) VALUES ($1,'Platform Operator',$2)",
        [credentials.login,await hashPassword(credentials.password)]);
    }
    await db.query('COMMIT');
  } catch(error) {await db.query('ROLLBACK');throw error;}
  return {databaseUrl:lab.connectionString('postgres','company_app',credentials.runtime),tenantPort:lab.endpoint.port};
}

export async function publishFixture(lab,customer,operatorLogin) {
  const result=await lab.provision(customer);
  const connection=await lab.connect('postgres');
  try {
    await connection.query('BEGIN');
    await connection.query("INSERT INTO company.customers(id,code,name,address,site_name,location,contact_name,contact_role,phone,status,requested_by,database_name,runtime_login,runtime_secret) SELECT $1,$2,$3,'Synthetic demo','Main campus','Local test','Demo staff','Hospital Administrator','0000000000','active',id,$4,$5,$6 FROM company.operators WHERE login=$7 ON CONFLICT(id) DO NOTHING",
      [customer.id,'DEMO-'+customer.slug.toUpperCase(),customer.hospitalName,customer.database,customer.principal,customer.secret,operatorLogin]);
    const logins=Object.keys(customer.staffPasswords).map(login=>login.replace('@lifehis.test','@'+customer.slug+'.pilot.test'));
    await connection.query("INSERT INTO company.memberships(login,customer_id,kind) SELECT unnest($1::text[]),$2,'fixture' ON CONFLICT(login) DO NOTHING",[logins,customer.id]);
    await connection.query('COMMIT');
    return result;
  } catch(error) {await connection.query('ROLLBACK');throw error;}
  finally {await connection.end();}
}

export async function startCompanyWorker(lab,{provision=managedProvisioner(lab),pollMs=0}={}) {
  const db=await lab.connect('postgres');
  let busy, timer, stopped=false;
  const event=(customer,action)=>db.query('INSERT INTO company.events(customer_id,operator_id,action) VALUES($1,$2,$3)',
    [customer.id,customer.requested_by,action]);
  async function tick() {
    const {rows:[lock]}=await db.query("SELECT pg_try_advisory_lock(hashtext('lifehis:company-worker')) AS acquired");
    if(!lock.acquired) return false;
    try {
      const customer=await transaction(async()=>{
        const {rows:[row]}=await db.query(`SELECT * FROM company.customers WHERE status IN ('queued','provisioning','activating')
          OR (status='failed' AND pending_action='retry') OR (status='ready' AND pending_action='activate')
          ORDER BY created_at LIMIT 1 FOR UPDATE`);
        if(!row) return;
        const activation=row.status==='activating' || row.pending_action==='activate';
        if(!['activating','provisioning'].includes(row.status)) {
          await db.query('UPDATE company.customers SET status=$2,pending_action=NULL,failure=NULL WHERE id=$1',
            [row.id,activation?'activating':'provisioning']);
          await event(row,activation?'Activation started':'Provisioning started');
        }
        return {...row,activation};
      });
      if(!customer) return false;
      try {
        const {rows:accounts}=await db.query("SELECT login,name,kind,password_hash FROM company.memberships WHERE customer_id=$1",[customer.id]);
        const result=await provision(customer,accounts,customer.activation);
        await transaction(async()=>{
          await db.query('UPDATE company.customers SET status=$2,database_name=$3,runtime_login=$4 WHERE id=$1',
            [customer.id,customer.activation?'active':'ready',result.database,result.principal]);
          await event(customer,customer.activation?'Hospital activated':'Database validated');
        });
      } catch {
        await transaction(async()=>{
          await db.query("UPDATE company.customers SET status='failed',failure=$2 WHERE id=$1",[customer.id,
            customer.activation?'Activation checks failed.':'Database provisioning or validation failed.']);
          await event(customer,customer.activation?'Activation failed':'Provisioning failed');
        });
      }
      return true;
    } finally {await db.query("SELECT pg_advisory_unlock(hashtext('lifehis:company-worker'))");}
  }
  async function transaction(body) {
    await db.query('BEGIN');
    try {
      const result=await body();
      await db.query('COMMIT');
      return result;
    } catch(error) {await db.query('ROLLBACK');throw error;}
  }
  const run=()=>{
    if(!stopped && !busy) busy=tick().finally(()=>{busy=null;});
    return busy;
  };
  if(pollMs) {
    timer=setInterval(()=>void run()?.catch(()=>console.error('Company provisioning worker could not poll the directory.')),pollMs);
  }
  return {run,stop:async()=>{
    stopped=true;
    clearInterval(timer);
    try {await busy;} finally {await db.end();}
  }};
}
