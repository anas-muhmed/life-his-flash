import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import {startLocal,signIn} from '../scripts/local-runtime.mjs';

test('Administration Group Master permissions, ledger references, concurrency and protected history', {timeout:70_000},async t=>{
  const run=await startLocal();
  t.after(()=>run.stop());
  const db=run.admin,path='/api/v1/admin/groups';
  const [admin,other,branch,reception,reader]=await Promise.all(['it.admin','it.reviewer','branch.it','reception.one','master.viewer']
    .map(alias=>signIn(run.url,run.staff,alias)));
  const call=(cookie,url=path,body)=>run.app.inject({
    url,method:body?'POST':'GET',headers:cookie?{cookie}:{},payload:body,
  });
  const entry=(code,gtype='Service Group',fields={})=>({
    gtype,code,name:code,parentId:null,active:true,opInc:null,ipInc:null,opDisc:null,ipDisc:null,...fields,
  });
  const expect=(result,status)=>{
    assert.equal(result.statusCode,status,result.body);
    return result.json();
  };
  const edit=(cookie,row,fields)=>call(cookie,path+'/'+row.id+'/edit',{
    ...entry(row.code,row.gtype,{name:row.name,parentId:row.parentId,active:row.active,
      opInc:row.opInc,ipInc:row.ipInc,opDisc:row.opDisc,ipDisc:row.ipDisc}),revision:row.revision,...fields,
  });
  assert.equal((await call()).statusCode,401);
  assert.equal((await call(reception)).statusCode,403);
  await db.query("INSERT INTO his.role_permissions(role_id,permission) VALUES ('master-reviewer','admin.groups.view')");
  assert.deepEqual(expect(await call(reader),200).groups,[]);
  assert.equal((await call(reader,path,entry('NO-WRITE'))).statusCode,403);
  const {rows:ledgers}=await db.query(`
    INSERT INTO his.ledgers(group_id,account_type_id,code,name)
    SELECT g.id,t.id,x.code,x.name FROM (VALUES
      ('income','INC-X','Laboratory Income'),('expense','DISC-X','Patient Discount'),('asset','ASSET-X','Cash Drawer')
    ) x(root_kind,code,name) JOIN his.account_groups g USING(root_kind)
    CROSS JOIN his.account_types t WHERE t.name='Cash' RETURNING id,code`);
  const ids=Object.fromEntries(ledgers.map(l=>[l.code,l.id]));
  const lab=expect(await call(admin,path,entry('LAB','Service Group',{
    name:'Laboratory',opInc:ids['INC-X'],ipInc:ids['INC-X'],opDisc:ids['DISC-X'],ipDisc:ids['DISC-X'],
  })),201);
  const child=expect(await call(other,path,entry('HAEM','Service Group',{parentId:lab.id})),201);
  const billing=expect(await call(admin,path,entry('RAD','Billing Group')),201);
  const billingChild=expect(await call(admin,path,entry('RAD-SUB','Billing Group',{parentId:billing.id})),201);
  assert.equal(billingChild.parentId,billing.id);
  assert.equal(expect(await edit(admin,billing,{parentId:billingChild.id}),409).code,'GROUP_CYCLE');
  const drug=expect(await call(admin,path,entry('DRUG','Drug Group')),201);
  expect(await call(admin,path,entry('ANTIBIO','Drug Group',{parentId:drug.id})),201);
  assert.deepEqual(expect(await call(admin),200).ledgers.map(x=>x.code).sort(),['DISC-X','INC-X']);
  expect(await call(branch,path,entry('LAB')),201);
  assert.deepEqual(expect(await call(branch),200).groups.map(x=>x.code),['LAB']);
  expect(await edit(branch,lab,{name:'Other facility'}),404);
  assert.equal(expect(await call(branch,path,entry('FOREIGN','Service Group',{parentId:lab.id})),409).code,'GROUP_PARENT_UNAVAILABLE');
  assert.equal(expect(await call(admin,path,entry('NO-NEST','Billing Group',{parentId:lab.id})),409).code,'GROUP_PARENT_UNAVAILABLE');
  assert.equal(expect(await call(admin,path,entry('WRONG-TYPE','Drug Group',{parentId:lab.id})),409).code,'GROUP_PARENT_UNAVAILABLE');
  assert.equal(expect(await call(admin,path,entry('SAME-NAME','Service Group',{name:'laboratory'})),409).code,'GROUP_NAME_EXISTS');
  assert.equal(expect(await call(admin,path,entry('INVALID','Service Group',{opInc:ids['ASSET-X']})),409).code,'GROUP_LEDGER_UNAVAILABLE');
  assert.equal(expect(await call(admin,path,entry('INVALID','Service Group',{opDisc:ids['INC-X']})),409).code,'GROUP_LEDGER_UNAVAILABLE');
  assert.equal(expect(await edit(admin,lab,{parentId:child.id}),409).code,'GROUP_CYCLE');
  assert.equal(expect(await edit(admin,lab,{active:false}),409).code,'GROUP_STATUS_CONFLICT');
  const duplicates=await Promise.all([admin,other].map(cookie=>call(cookie,path,entry('DUPE'))));
  assert.deepEqual(duplicates.map(r=>r.statusCode).sort(),[201,409]);
  const x=expect(await call(admin,path,entry('X1')),201),y=expect(await call(other,path,entry('Y1')),201);
  const moves=await Promise.all([edit(admin,x,{parentId:y.id}),edit(other,y,{parentId:x.id})]);
  assert.deepEqual(moves.map(r=>r.statusCode).sort(),[200,409]);
  assert.equal(moves.find(r=>r.statusCode===409).json().code,'GROUP_CYCLE');
  expect(await edit(other,child,{active:false}),200);
  const inactive=expect(await edit(admin,lab,{name:'Lab and Pathology',active:false}),200);
  assert.equal(expect(await edit(other,lab,{name:'Stale'}),409).code,'GROUP_CHANGED');
  const audit=expect(await call(admin,'/api/v1/admin/audit?source=his.administration_groups'),200).items
    .filter(row=>row.record.id===lab.id);
  assert.deepEqual(audit.map(row=>row.action),['UPDATE','INSERT']);
  assert.equal(audit[0].prior.name,'Laboratory');
  assert.equal(audit[0].after.name,inactive.name);
  assert.ok(audit.every(row=>row.actorId==='IT01'));
  assert.ok(expect(await call(branch,'/api/v1/admin/audit?source=his.administration_groups'),200).items
    .every(row=>row.record.id!==lab.id));
  const {rows:[meta]}=await db.query(`SELECT created_user,created_date,created_time,created_ip,updated_by_name,updated_date,updated_time,updated_ip
    FROM his.administration_groups WHERE id=$1`,[lab.id]);
  assert.ok(Object.values(meta).every(Boolean));
  const runtime=new pg.Client({connectionString:run.runtime});
  await runtime.connect();
  try {
    await assert.rejects(runtime.query('DELETE FROM his.z_administration_groups'),{code:'42501'});
  } finally {await runtime.end();}
  await db.query("ALTER TABLE his.z_administration_groups ADD CONSTRAINT reject_group_audit_test CHECK (after->>'code'<>'ROLLBACK')");
  assert.equal((await call(admin,path,entry('ROLLBACK'))).statusCode,500);
  assert.ok(expect(await call(admin),200).groups.every(row=>row.code!=='ROLLBACK'));
});
