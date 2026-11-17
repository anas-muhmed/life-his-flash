import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { startLocal, signIn } from '../scripts/local-runtime.mjs';

test('Service Center API, append-only history and authenticated metadata', {timeout:90_000}, async t=>{
  const run=await startLocal({timing:true});
  t.after(()=>run.stop());
  const [admin,second,other,reception,viewer]=await Promise.all(['it.admin','it.reviewer','branch.it','reception.one','master.viewer']
    .map(name=>signIn(run.url,run.staff,name)));
  const route='/api/v1/admin/service-centers';
  const request=async (actor,path='',body)=>{
    const response=await fetch(run.url+route+path,{method:body?'POST':'GET',headers:{cookie:actor,
      'x-forwarded-for':'203.0.113.99',...(body?{'content-type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});
    return {status:response.status, data:await response.json()};
  };
  const record={code:'sc-ver',name:'Verification Center',type:'Diagnostic',location:'Ground floor',active:true};
  const {status,data:{id}}=await request(admin,'',record);
  assert.equal(status,201);
  assert.equal((await request(reception,'',record)).status,403);
  assert.equal((await request(viewer)).status,403);
  assert.equal((await request(viewer,'',record)).status,403);
  assert.equal((await request(other,'/'+id+'/status',{active:false,revision:0})).status,404);
  assert.equal((await request(other,'?q=SC-VER')).data.items.length,0);
  assert.equal((await request(other,'',record)).status,201);
  assert.equal((await request(admin,'',{...record,name:'Unique name'})).data.code,'DUPLICATE_CODE');
  assert.equal((await request(admin,'',{...record,code:'SC-OTHER',name:'verification center'})).data.code,'DUPLICATE_NAME');
  assert.equal((await request(admin,'',{...record,code:'_bad'})).status,400);
  assert.equal((await request(admin,'',{...record,type:'Unknown'})).status,400);
  assert.equal((await request(second,'?q=ground%20floor')).data.items.find(x=>x.id===id)?.code,'SC-VER');
  const get=async()=> (await run.admin.query("SELECT *,host(created_ip) cip,host(updated_ip) uip FROM his.service_centers WHERE id=$1",[id])).rows[0];
  const original=await get();
  assert.equal(original.created_user,'Demo IT Admin');
  assert.equal(original.created_user_id,'IT01');
  assert.equal(original.cip,'127.0.0.1');
  assert.ok(original.created_at && original.created_date && original.created_time);
  assert.equal(original.updated_at,null);
  const {active,...editable}=record;
  assert.equal((await request(second,'/'+id+'/edit',{...editable,location:'First floor',revision:0})).status,200);
  const updated=await get();
  for (const key of ['created_at','created_date','created_time','created_user','created_user_id','cip']) assert.deepEqual(updated[key],original[key]);
  assert.equal(updated.updated_by_name,'Demo IT Reviewer');
  assert.equal(updated.updated_user_id,'IT02');
  assert.equal(updated.uip,'127.0.0.1');
  assert.ok(updated.updated_at>updated.created_at && updated.updated_date && updated.updated_time);
  assert.equal((await request(admin,'/'+id+'/edit',{...editable,revision:0})).data.code,'CENTER_CHANGED');

  const history=async()=>(await run.admin.query(`SELECT *,host(source_ip) ip FROM audit.z_service_centers
    WHERE record_id->>'id'=$1 ORDER BY event_id`,[id])).rows;
  const events=await history();
  assert.deepEqual(events.map(x=>x.operation),['INSERT','UPDATE']);
  assert.equal(events[1].prior.location,'Ground floor');
  assert.equal(events[1].after.location,'First floor');
  assert.equal(events[1].provenance,'authenticated-http-peer');
  assert.equal(events[1].actor_id,'IT02');
  assert.equal(events[1].ip,'127.0.0.1');
  assert.equal(events[1].facility_id,'MAIN');
  assert.ok(events[1].request_id && events[1].transaction_id);

  await run.admin.query("UPDATE his.departments SET service_center_id=$1 WHERE facility_id='MAIN' AND id='D02'",[id]);
  const toggle=revision=>request(admin,'/'+id+'/status',{active:false,revision});
  assert.equal((await toggle(1)).data.code,'CENTER_IN_USE');
  await run.admin.query("UPDATE his.departments SET service_center_id=NULL WHERE facility_id='MAIN' AND id='D02'");
  await run.admin.query(`ALTER TABLE audit.z_service_centers ADD CONSTRAINT synthetic_audit_failure
    CHECK (after->>'active' <> 'false') NOT VALID`);
  assert.equal((await toggle(1)).status,500);
  assert.equal((await get()).active,true);
  assert.equal((await history()).length,2);
  await run.admin.query('ALTER TABLE audit.z_service_centers DROP CONSTRAINT synthetic_audit_failure');
  assert.equal((await toggle(1)).status,200);
  assert.equal((await get()).active,false);
  await assert.rejects(run.admin.query("UPDATE his.departments SET service_center_id=$1 WHERE facility_id='MAIN' AND id='D02'",[id]),
    {code:'23514',constraint:'service_center_active_dependency'});
  assert.equal((await request(second,'/'+id+'/status',{active:true,revision:2})).status,200);

  await run.admin.query(`CREATE ROLE synthetic_support;
    GRANT USAGE ON SCHEMA his TO synthetic_support;
    GRANT SELECT,UPDATE(location) ON his.service_centers TO synthetic_support`);
  const direct=new pg.Client({connectionString:run.runtime});
  await direct.connect();
  try {
    await assert.rejects(direct.query('DELETE FROM audit.z_service_centers'),{code:'42501'});
  } finally { await direct.end(); }
  await run.admin.query("SET SESSION AUTHORIZATION synthetic_support");
  try {
    await run.admin.query(`SELECT set_config('his.verified_actor','{"id":"fake","name":"fake"}',false)`);
    await run.admin.query('UPDATE his.service_centers SET location=$2 WHERE id=$1',[id,'Annex']);
    await assert.rejects(run.admin.query('ALTER TABLE his.service_centers DISABLE TRIGGER history_capture'),{code:'42501'});
  } finally {
    await run.admin.query('RESET SESSION AUTHORIZATION');
    await run.admin.query('RESET his.verified_actor');
  }
  const last=(await history()).at(-1);
  assert.equal(last.actor_id,null);
  assert.equal(last.actor_name,'synthetic_support');
  assert.equal(last.db_principal,'synthetic_support');
  assert.equal(last.provenance,'database-peer');
  assert.equal(last.after.location,'Annex');
  await assert.rejects(run.admin.query('TRUNCATE audit.z_service_centers'),{code:'42501'});

  const missing=(await run.admin.query(`SELECT table_schema,table_name FROM information_schema.tables t
    WHERE table_type='BASE TABLE' AND (table_schema IN ('his','audit') OR table_name='his_migrations')
    AND (SELECT count(*) FROM information_schema.columns c WHERE (c.table_schema,c.table_name)=(t.table_schema,t.table_name)
      AND c.column_name=ANY(ARRAY['created_user','created_user_id','created_at','created_date','created_time','created_ip',
        'updated_by_name','updated_user_id','updated_at','updated_date','updated_time','updated_ip'])) <> 12`)).rows;
  assert.deepEqual(missing,[]);
  const session=(await run.admin.query("SELECT actor_id,after FROM audit.z_staff_sessions WHERE actor_id='IT01' LIMIT 1")).rows[0];
  assert.equal(session.actor_id,'IT01');
  assert.equal('token_hash' in session.after,false);
  await run.admin.query(`INSERT INTO his.service_centers(facility_id,code,name,type)
    SELECT 'MAIN','SC-PAGE-'||lpad(n::text,2,'0'),'Pagination '||n,'Clinical' FROM generate_series(1,28) n`);
  const first=(await request(admin,'?q=Pagination')).data;
  const next=(await request(admin,'?q=Pagination&after='+first.next)).data;
  assert.equal(first.items.length,25);
  assert.equal(next.items.length,3);
  assert.equal(new Set([...first.items,...next.items].map(row=>row.id)).size,28);
});
