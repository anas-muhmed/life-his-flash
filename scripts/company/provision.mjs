import assert from 'node:assert/strict';
import { migrate, seed } from '../prepare-db.mjs';
import { ident, validateRuntime, validateSchema } from '../saas-pilot/provision.mjs';

export function managedProvisioner(lab) {
  return async function provision(customer,accounts,activation) {
    await lab.verify();
    const {id,runtime_secret:secret}=customer;
    assert.match(id,/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
    assert.match(secret,/^[A-Za-z0-9_-]{32}$/);
    const suffix=id.replaceAll('-','');
    const database='pilot_hospital_'+suffix;
    const principal='pilot_runtime_'+suffix;
    const owner=database+'_owner';
    const dbName=ident(database),login=ident(principal),ownerRole=ident(owner);
    const {admin,connect}=lab;
    const tag='lifehis-company:'+id;
    const {rows:roles}=await admin.query("SELECT rolname,rolcanlogin,rolsuper,rolcreatedb,rolcreaterole,rolreplication,rolbypassrls,shobj_description(oid,'pg_authid') AS tag FROM pg_roles WHERE rolname=ANY($1)",[[owner,principal]]);
    if(!roles.length && !activation) {
      // Both role reservations and their ownership tags commit together.
      await admin.query('BEGIN');
      try {
        await admin.query('CREATE ROLE '+ownerRole+' NOLOGIN');
        await admin.query('CREATE ROLE '+login+" LOGIN IN ROLE his_runtime PASSWORD '"+secret+"'");
        await admin.query("COMMENT ON ROLE "+ownerRole+" IS '"+tag+"'; COMMENT ON ROLE "+login+" IS '"+tag+"'");
        await admin.query('COMMIT');
      } catch(error) {await admin.query('ROLLBACK');throw error;}
    } else {
      assert.equal(roles.length,2,'Incomplete role reservation');
      assert.ok(roles.every(role=>role.tag===tag && role.rolcanlogin===(role.rolname===principal) &&
        !role.rolsuper && !role.rolcreatedb && !role.rolcreaterole && !role.rolreplication && !role.rolbypassrls),
      'Role reservation mismatch');
    }
    const {rows:[existing]}=await admin.query('SELECT pg_get_userbyid(datdba) AS owner FROM pg_database WHERE datname=$1',[database]);
    if(!existing && !activation) await admin.query('CREATE DATABASE '+dbName+' OWNER '+ownerRole+' TEMPLATE template0 ALLOW_CONNECTIONS false');
    else assert.equal(existing?.owner,owner,'Database owner mismatch');
    if(!activation) await admin.query('REVOKE ALL ON DATABASE '+dbName+' FROM PUBLIC; ALTER DATABASE '+dbName+' ALLOW_CONNECTIONS true');

    const db=await connect(database);
    try {
      await db.query('SET ROLE '+ownerRole);
      if(!activation) {
        await db.query("REVOKE ALL ON SCHEMA public FROM PUBLIC; CREATE TABLE IF NOT EXISTS public.lifehis_customer_identity (singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton), customer_id uuid UNIQUE NOT NULL, ready boolean NOT NULL DEFAULT false, initialized boolean NOT NULL DEFAULT false)");
        await db.query('INSERT INTO public.lifehis_customer_identity(customer_id) VALUES ($1) ON CONFLICT(singleton) DO NOTHING',[id]);
      }
      const {rows:[marker]}=await db.query('SELECT customer_id,ready,initialized FROM public.lifehis_customer_identity WHERE singleton');
      assert.equal(marker?.customer_id,id,'Database marker mismatch');
      if(activation) assert.ok(marker.initialized && marker.ready,'Hospital has not been provisioned');
      else {
        await migrate(db);
        if(!marker.initialized) {
          const initialAccounts=accounts.map(account=>({
            site:'MAIN',id:account.kind==='admin'?'IT01':'REC01',name:account.name,
            designation:account.kind==='admin'?'IT Administrator':'OP Receptionist',
            role:account.kind==='admin'?'it-admin':'registration',login:account.login,passwordHash:account.password_hash,
          }));
          assert.equal(initialAccounts.length,2);
          await seed(db,undefined,true,{initialAccounts,finalize:async tx=>{
            await tx.query("UPDATE his.facilities SET name=$1 WHERE id='MAIN'",[customer.site_name]);
            await tx.query("INSERT INTO his.hospital_settings(facility_id,display_name) VALUES ('MAIN',$1)",[customer.name]);
            await tx.query('UPDATE public.lifehis_customer_identity SET initialized=true WHERE singleton');
          }});
        }
        await db.query('GRANT USAGE ON SCHEMA public TO '+login+'; GRANT SELECT ON public.lifehis_customer_identity TO '+login);
        await admin.query('GRANT CONNECT ON DATABASE '+dbName+' TO '+login);
      }
      await validateSchema(db);
      const {rows:staff}=await db.query(`SELECT i.login,i.password_hash,e.id,r.role_id
        FROM his.staff_identities i JOIN his.employees e ON (e.facility_id,e.id)=(i.facility_id,i.employee_id)
        JOIN his.employee_roles r ON (r.facility_id,r.employee_id)=(e.facility_id,e.id)
        JOIN his.roles assigned ON assigned.id=r.role_id AND assigned.active
          AND (assigned.facility_id IS NULL OR assigned.facility_id=e.facility_id)
        WHERE i.facility_id='MAIN' AND e.active AND i.login=ANY($1)`,[accounts.map(account=>account.login)]);
      assert.ok(accounts.length===2 && accounts.every(account=>staff.some(row=>
        row.login===account.login && row.password_hash===account.password_hash &&
        (account.kind==='admin'?row.id==='IT01' && row.role_id==='it-admin':row.id==='REC01' && row.role_id==='registration'))),
      'Initial staff assignments failed validation');
      await validateRuntime(connect,{id,database,principal,secret,ready:marker.ready});
      if(!marker.ready) await db.query('UPDATE public.lifehis_customer_identity SET ready=true WHERE singleton');
      return {database,principal};
    } finally {await db.end();}
  };
}
