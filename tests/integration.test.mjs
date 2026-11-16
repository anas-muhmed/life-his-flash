import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { signIn, startLocal } from '../scripts/local-runtime.mjs';
import { migrate } from '../scripts/prepare-db.mjs';

const base = {
  firstName:'Isha',lastName:'Synthetic',mobile:'0000000123',age:35,sex:'Female',address:'',
  category:'General',departmentId:'D02',consultantId:'DR01',visitMode:'Walk-in',
};

test('Slice 1 against a provisioned PostgreSQL cluster', {timeout:120_000}, async t => {
  const run=await startLocal({timing:true});
  t.after(()=>run.stop());
  const {url,staff,admin}=run;
  const [first,second,observer,branch,reviewer]=await Promise.all([
    'reception.one','reception.two','queue.viewer','branch.reception','master.viewer',
  ].map(alias=>signIn(url,staff,alias)));

  const request=(path,{cookie,body,key,headers={}}={})=>fetch(url+path,{
    method:body === undefined ? 'GET' : 'POST',
    headers:{
      ...(cookie ? {cookie} : {}),...(body === undefined ? {} : {'content-type':'application/json'}),
      ...(key ? {'idempotency-key':key} : {}),...headers,
    },
    body:body === undefined ? undefined : JSON.stringify(body),
  });
  const register=(body=base,key=randomUUID(),cookie=first)=>request('/api/v1/patients/registrations',{cookie,body,key});
  const search=(term,cookie)=>request('/api/v1/patients/search',{cookie,body:{term}});
  const counts=async()=>{
    const result=await admin.query(`
      SELECT (SELECT count(*)::int FROM his.patients) AS patients,
       (SELECT count(*)::int FROM his.encounters) AS encounters, (SELECT count(*)::int FROM his.op_visits) AS visits,
       (SELECT count(*)::int FROM his.op_tokens) AS tokens, (SELECT count(*)::int FROM his.audit_events) AS audits,
       (SELECT count(*)::int FROM his.registration_commands) AS commands
    `);
    return result.rows[0];
  };

  await t.test('health, readiness, repeatable migration and generated OpenAPI', async ()=>{
    assert.deepEqual(await (await request('/health')).json(),{status:'ok'});
    assert.deepEqual(await (await request('/ready')).json(),{status:'ready'});
    const migrationLedger='SELECT filename, checksum FROM public.his_migrations ORDER BY filename';
    const applied=(await admin.query(migrationLedger)).rows;
    await migrate(admin);
    assert.deepEqual((await admin.query(migrationLedger)).rows,applied);
    assert.ok(applied.some(row=>row.filename==='002_mobile_lookup.sql'));
    const lookup=(await admin.query(`SELECT indisvalid,indisunique,pg_get_indexdef(indexrelid) AS definition
      FROM pg_index WHERE indexrelid='his.patients_mobile_lookup_idx'::regclass`)).rows[0];
    assert.equal(lookup.indisvalid,true);
    assert.equal(lookup.indisunique,false);
    assert.match(lookup.definition,/USING btree \(mobile\)$/);
    const docs=await (await request('/api/v1/openapi.json')).json();
    assert.ok(docs.paths['/api/v1/patients/registrations'].post);
  });

  await t.test('issued staff cookie, denied anonymous or disallowed role and origin', async ()=>{
    assert.equal((await request('/api/v1/me')).status,401);
    const response=await request('/api/v1/auth/sign-in',{body:{login:'reception.one@lifehis.test',password:staff['reception.one@lifehis.test']}});
    assert.equal(response.status,200);
    assert.match(response.headers.get('set-cookie'),/HttpOnly; SameSite=Strict/i);
    assert.equal(response.headers.get('cache-control'),'no-store');
    const me=await (await request('/api/v1/me',{cookie:first})).json();
    assert.equal(me.id,'REC01');
    assert.equal(me.facilityId,'MAIN');
    const bad = await request('/api/v1/auth/sign-in',{body:{login:'reception.one@lifehis.test',password:'bad-fixture-value'}});
    assert.equal(bad.status,401);
    assert.equal((await register(base,randomUUID(),observer)).status,403);
    assert.equal((await search('Asha',observer)).status,403);
    assert.equal((await request('/api/v1/op/queue',{cookie:observer})).status,200);
    assert.equal((await request('/api/v1/admin/core-masters',{cookie:first})).status,403);
    assert.equal((await request('/api/v1/patients/registrations',{
      cookie:first,body:base,key:randomUUID(),headers:{origin:'https://example.test'},
    })).status,403);
  });

  await t.test('scoped options, core masters, normalized shared mobile and bounded reads', async ()=>{
    const main=await (await request('/api/v1/op/registration-options',{cookie:first})).json();
    const other=await (await request('/api/v1/op/registration-options',{cookie:branch})).json();
    assert.ok(main.consultants.some(c=>c.id==='DR01' && c.newVisitMinor===80000));
    assert.ok(other.consultants.some(c=>c.id==='DR01' && c.newVisitMinor===60000));
    assert.ok(!main.consultants.some(c=>c.id==='DR99') && !main.departments.some(d=>d.id==='D99'));
    const master=await (await request('/api/v1/admin/core-masters',{cookie:reviewer})).json();
    assert.ok(master.roles.some(role=>role.name==='OP Receptionist' && role.assignedStaff===2));
    assert.deepEqual((await (await search('00000 00001',first)).json()).items.map(p=>p.uhid),['LH-00-90001','LH-00-90002']);
    assert.deepEqual((await (await search('00000 00001',branch)).json()).items.map(p=>p.uhid),['LH-00-90003']);
    assert.equal((await search('%_',first)).status,400);
  });

  await t.test('validation and cross-department/inactive consultant rejections have no side effects', async ()=>{
    const before=await counts();
    for (const [form,code] of [
      [{...base,age:-1},400],[{...base,mobile:'12345'},400],[{...base,firstName:'  '},400],
      [{...base,birthDate:'2026-02-30'},400],[{...base,birthDate:'2999-01-01'},400],
      [{...base,birthDate:'0000-01-01'},400],[{...base,firstName:'Invalid\u0000Name'},400],
      [{...base,facilityId:'BRANCH'},400],[{...base,consultantId:'DR99'},409],
      [{...base,consultantId:'DR02'},409],[{...base,departmentId:'D99'},409],
    ]) assert.equal((await register(form)).status,code);
    assert.equal((await request('/api/v1/patients/registrations',{cookie:first,body:base})).status,400);
    assert.deepEqual(await counts(),before);
  });

  await t.test('one atomic registration for 12 simultaneous retries; independent staff and facility scopes', async ()=>{
    const before=await counts();
    const key=randomUUID();
    const responses=await Promise.all(Array.from({length:12},()=>register(base,key)));
    assert.equal(responses.filter(r=>r.status===201).length,1);
    assert.equal(responses.filter(r=>r.status===200).length,11);
    const created=responses.find(r=>r.status===201);
    const trace=created.headers.get('x-request-id');
    assert.match(created.headers.get('server-timing'),/queries;desc="12"/);
    const results=await Promise.all(responses.map(r=>r.json()));
    const result=results[0];
    assert.ok(results.every(x=>JSON.stringify(x)===JSON.stringify(result)));
    assert.equal(result.token.status,'Waiting');
    assert.match(result.patient.uhid,/^LH-\d{2}-\d{5,}$/);
    assert.equal((await register({...base,lastName:'Different'},key)).status,409);
    for (const [name,count] of Object.entries(await counts())) assert.equal(count,before[name]+1,name);
    const audit=(await admin.query('SELECT actor_id, correlation_id FROM his.audit_events WHERE resource_id=$1',[result.patient.id])).rows[0];
    assert.deepEqual(audit,{actor_id:'REC01',correlation_id:trace});
    assert.equal((await (await search(result.patient.uhid,second)).json()).items[0].id,result.patient.id);
    assert.equal((await (await search(result.patient.uhid,branch)).json()).items.length,0);
    assert.equal((await request('/api/v1/patients/'+result.patient.id,{cookie:branch})).status,404);
    assert.equal((await (await request('/api/v1/op/queue',{cookie:second})).json()).items[0].id,result.token.id);
    assert.equal((await (await request('/api/v1/op/queue',{cookie:branch})).json()).items.length,0);
  });

  await t.test('independent registration commands can share a mobile without ID collisions', async ()=>{
    const responses=await Promise.all(Array.from({length:10},(_,i)=>register({...base,firstName:'Shared',lastName:'Synthetic '+i},randomUUID(),i%2 ? first:second)));
    assert.ok(responses.every(r=>r.status===201));
    const results=await Promise.all(responses.map(r=>r.json()));
    assert.equal(new Set(results.map(r=>r.patient.uhid)).size,10);
    assert.equal(new Set(results.map(r=>r.token.code)).size,10);
    const lookup=await (await search(base.mobile,second)).json();
    assert.equal(lookup.items.length,8);
    assert.equal(lookup.hasMore,true);
  });

  await t.test('injected audit failure rolls back all writes and permits a later retry', async ()=>{
    const before=await counts();
    await admin.query(`
      CREATE FUNCTION his.test_fail_audit() RETURNS trigger LANGUAGE plpgsql AS
      $$ BEGIN RAISE EXCEPTION 'synthetic injected failure'; END $$;
      CREATE TRIGGER test_fail_audit BEFORE INSERT ON his.audit_events
      FOR EACH ROW EXECUTE FUNCTION his.test_fail_audit();
    `);
    const key=randomUUID();
    try {
      const failed=await register({...base,firstName:'Rollback'},key);
      assert.equal(failed.status,500);
      assert.equal((await failed.json()).code,'SERVER_ERROR');
      assert.deepEqual(await counts(),before);
    } finally {
      await admin.query('DROP TRIGGER test_fail_audit ON his.audit_events; DROP FUNCTION his.test_fail_audit()');
    }
    assert.equal((await register({...base,firstName:'Rollback'},key)).status,201);
  });

  await t.test('database enforces facility link and runtime cannot change audit', async ()=>{
    const f=(await admin.query("SELECT id FROM his.patients WHERE facility_id='BRANCH' LIMIT 1")).rows[0];
    const runtime=new pg.Client({connectionString:run.runtime});
    await runtime.connect();
    try {
      await assert.rejects(runtime.query(`INSERT INTO his.encounters(facility_id,patient_id,department_id,consultant_id,service_day,opened_by)
        VALUES ('MAIN',$1,'D02','DR01',CURRENT_DATE,'REC01')`,[f.id]),{code:'23503'});
      await assert.rejects(runtime.query("UPDATE his.audit_events SET action='other'"),{code:'42501'});
      await assert.rejects(runtime.query('DELETE FROM his.audit_events'),{code:'42501'});
    } finally { await runtime.end(); }
  });

  await t.test('live grants and sign-out revocation are enforced', async ()=>{
    await admin.query("DELETE FROM his.employee_roles WHERE facility_id='MAIN' AND employee_id='REC01'");
    assert.equal((await register(base,randomUUID(),first)).status,403);
    assert.equal((await fetch(url+'/api/v1/auth/sign-out',{method:'POST',headers:{cookie:second}})).status,204);
    assert.equal((await request('/api/v1/me',{cookie:second})).status,401);
    assert.equal((await request('/api/v1/me',{cookie:branch})).status,200);
  });
});
