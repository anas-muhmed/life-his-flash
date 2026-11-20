import assert from 'node:assert/strict';
import test from 'node:test';
import {randomUUID} from 'node:crypto';
import {startLocal,signIn} from '../scripts/local-runtime.mjs';

test('Department writes are scoped, dependency-safe and audited atomically', {timeout:90000},async t=>{
  const run=await startLocal({timing:true});
  t.after(()=>run.stop());
  const it=await signIn(run.url,run.staff,'it.admin');
  const reviewer=await signIn(run.url,run.staff,'it.reviewer');
  const branch=await signIn(run.url,run.staff,'branch.it');
  const reception=await signIn(run.url,run.staff,'reception.one');
  const base='/api/v1/admin/departments';
  async function request(cookie,path='',body) {
    const started=performance.now();
    const response=await fetch(run.url+base+path,{
      method:body?'POST':'GET',headers:{cookie,...(body?{'content-type':'application/json'}:{})},
      body:body?JSON.stringify(body):undefined
    });
    return {status:response.status,data:await response.json(),ms:performance.now()-started,timing:response.headers.get('server-timing')};
  }
  const ready=await request(it);
  assert.equal(ready.status,200);
  const center=ready.data.centers.find(row=>row.active);
  const inactive=ready.data.centers.find(row=>!row.active);
  const branchCenter=(await request(branch)).data.centers.find(row=>row.active);
  const otherCenter=ready.data.centers.find(row=>row.active && row.id!==center.id);
  assert.ok(otherCenter);
  const original={code:'dept-demo',name:'Imaging Services',type:'Diagnostic',scId:center.id,hod:'Dr. Demo One'};
  assert.equal((await request(reception)).status,403);
  assert.equal((await request(reception,'',{...original,active:true})).status,403);
  for(const bad of [randomUUID(),inactive.id,branchCenter.id]) {
    const rejected=await request(it,'',{...original,scId:bad,active:true});
    assert.equal(rejected.status,409);
    assert.equal(rejected.data.code,'DEPARTMENT_CENTER_UNAVAILABLE');
  }
  assert.equal((await request(it,'',{...original,active:true,name:'  '})).status,400);
  assert.equal((await request(it,'',{...original,active:true,type:'Other'})).status,400);
  const created=await request(it,'',{...original,active:true});
  assert.equal(created.status,201);
  const {id}=created.data;
  const current=async()=> (await run.admin.query('SELECT * FROM his.departments WHERE facility_id=$1 AND id=$2',['MAIN',id])).rows[0];
  const before=await current();
  assert.deepEqual([before.code,before.service_center_id,before.hod,before.revision],['DEPT-DEMO',center.id,'Dr. Demo One',0]);
  for(const key of ['created_user','created_user_id','created_date','created_time','created_ip','created_at']) assert.ok(before[key],key);
  assert.equal(before.updated_at,null);
  const visible=await request(reviewer,'?q=Demo%20One');
  assert.equal(visible.data.items[0].id,id);
  assert.equal(visible.data.items[0].staffCount,0);
  assert.equal((await request(branch,'?q=DEPT-DEMO')).data.items.length,0);
  assert.equal((await request(branch,'/'+id+'/edit',{...original,scId:branchCenter.id,revision:0})).status,404);
  assert.equal((await request(reception,'/'+id+'/edit',{...original,revision:0})).status,403);
  assert.equal((await request(it,'',{...original,active:true,name:'Second name'})).data.code,'DUPLICATE_CODE');
  assert.equal((await request(it,'',{...original,active:true,code:'OTHER'})).data.code,'DUPLICATE_NAME');
  assert.equal((await request(branch,'',{...original,scId:branchCenter.id,active:true})).status,201);
  const edit=await request(reviewer,'/'+id+'/edit',{...original,name:'Imaging Annex',hod:'Dr. Demo Two',scId:otherCenter.id,revision:0});
  assert.equal(edit.status,200);
  assert.equal(edit.data.revision,1);
  const after=await current();
  for(const key of ['created_user','created_user_id','created_date','created_time','created_ip','created_at']) assert.deepEqual(after[key],before[key]);
  for(const key of ['updated_by_name','updated_user_id','updated_date','updated_time','updated_ip','updated_at']) assert.ok(after[key],key);
  assert.deepEqual([after.name,after.hod,after.service_center_id],['Imaging Annex','Dr. Demo Two',otherCenter.id]);
  assert.equal((await request(it,'/'+id+'/edit',{...original,revision:0})).data.code,'DEPARTMENT_CHANGED');

  await run.admin.query(`ALTER TABLE his.z_departments ADD CONSTRAINT synthetic_department_audit_failure
    CHECK ((after->>'hod') IS DISTINCT FROM 'Rollback Marker') NOT VALID`);
  try {
    const blocked=await request(it,'/'+id+'/edit',{...original,hod:'Rollback Marker',revision:1});
    assert.equal(blocked.status,500);
    assert.deepEqual(await current(),after);
  } finally {
    await run.admin.query('ALTER TABLE his.z_departments DROP CONSTRAINT synthetic_department_audit_failure');
  }
  const assigned=ready.data.items.find(row=>row.code==='CARD');
  assert.ok(assigned.staffCount>0);
  assert.equal((await request(it,'/'+assigned.id+'/status',{active:false,revision:assigned.revision})).data.code,'DEPARTMENT_IN_USE');
  const disabled=await request(it,'/'+id+'/status',{active:false,revision:1});
  assert.equal(disabled.status,200);
  assert.equal((await current()).active,false);
  const enabled=await request(it,'/'+id+'/status',{active:true,revision:2});
  assert.equal(enabled.status,200);
  assert.equal((await current()).active,true);

  const history=(await run.admin.query(`
    SELECT operation,prior,after,actor_id,actor_name,source_ip,provenance,request_id,transaction_id
    FROM his.z_departments WHERE facility_id='MAIN' AND record_id->>'id'=$1 ORDER BY event_id`,[id])).rows;
  assert.deepEqual(history.map(e=>e.operation),['INSERT','UPDATE','UPDATE','UPDATE']);
  assert.equal(history[0].prior,null);
  assert.ok(history.every(e=>e.actor_id&&e.actor_name&&e.source_ip&&e.provenance==='authenticated-http-peer'&&e.request_id&&e.transaction_id));
  assert.deepEqual([history[1].prior.hod,history[1].after.hod],['Dr. Demo One','Dr. Demo Two']);
  assert.deepEqual([history[1].prior.name,history[1].after.name],['Imaging Services','Imaging Annex']);
  assert.equal(history[2].prior.active,true);
  assert.equal(history[2].after.active,false);
  assert.equal(history[3].after.active,true);
  const projected=await fetch(run.url+'/api/v1/admin/audit?source=his.departments',{headers:{cookie:it}});
  assert.equal(projected.status,200);
  const {items}=await projected.json();
  const remapped=items.find(row=>row.after?.mapping_changed);
  assert.ok(remapped);
  assert.equal(remapped.after.name,'Imaging Annex');
  assert.equal('service_center_id' in remapped.after,false);
  assert.equal('hod' in remapped.after,false);
  t.diagnostic(JSON.stringify(Object.fromEntries(Object.entries({list:visible,create:created,edit,deactivate:disabled})
    .map(([key,value])=>[key,{ms:Number(value.ms.toFixed(2)),timing:value.timing}]))));
});
