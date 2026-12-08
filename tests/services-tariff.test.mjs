import test from 'node:test';
import assert from 'node:assert/strict';
import {startLocal,signIn} from '../scripts/local-runtime.mjs';

test('Service catalogue preserves legacy rows and enforces facility, revision, classification and audit constraints', {timeout:60000},async t=>{
 const run=await startLocal();
 t.after(()=>run.stop());
 const [admin,other,reception]=await Promise.all(['it.admin','branch.it','reception.one'].map(alias=>signIn(run.url,run.staff,alias)));
 const path='/api/v1/admin/services';
 const call=(cookie,url=path,body)=>run.app.inject({url,headers:cookie?{cookie}:{},method:body?'POST':'GET',payload:body});
 const expect=(res,status)=>{assert.equal(res.statusCode,status,res.body);return res.json();};
 assert.equal((await call()).statusCode,401);
 assert.equal((await call(reception)).statusCode,403);
 const legacy=expect(await call(admin,path+'?q=CON001'),200).items[0];
 assert.equal(legacy.classification,null);
 assert.equal(legacy.standardMinor,80000);
 const options=expect(await call(admin,path+'/options'),200);
 const department=options.departments.find(d=>d.active&&d.centerId);
 const remoteCenter=expect(await call(other,path+'/options'),200).centers[0].id;
 const group=async (code,gtype)=>expect(await call(admin,'/api/v1/admin/groups',{gtype,code,name:code,parentId:null,active:true,opInc:null,ipInc:null,opDisc:null,ipDisc:null}),201);
 const linked=await group('SV-LAB','Service Group');
 const billing=await group('SV-BILL','Billing Group');
 const input={code:'SV-001',name:'Synthetic Lab Review',classification:'lab',departmentId:department.id,
  centerId:department.centerId,groupId:linked.id,standardMinor:12550,insuranceMinor:null,gstPercent:0,active:true,
  visitTypeIds:['VT1','VT2'],serviceCategory:'single',applicableGender:'Other',cptCode:'00123',sortOrder:7,autoProcessable:true,sendToPatient:true,isExternal:true};
 assert.equal((await call(reception,path,input)).statusCode,403);
 assert.equal((await call(admin,path,{...input,classification:'laboratory'})).statusCode,400);
 assert.equal((await call(admin,path,{...input,visitTypeIds:['NOT-FOUND']})).statusCode,409);
 assert.equal((await call(admin,path,{...input,standardMinor:125.5})).statusCode,400);
 assert.equal((await call(admin,path,{...input,groupId:billing.id})).statusCode,409);
 assert.equal((await call(admin,path,{...input,centerId:remoteCenter})).statusCode,409);
 const created=expect(await call(admin,path,input),201);
 assert.equal(expect(await call(admin,path,input),409).code,'DUPLICATE_SERVICE_CODE');
 assert.equal(expect(await call(other,path+'?q=SV-001'),200).total,0);
 assert.equal((await call(other,path+'/'+created.id+'/status',{active:false,revision:0})).statusCode,404);
 const editPath=path+'/'+created.id+'/edit';
 const revisions=await Promise.all([
  call(admin,editPath,{...input,revision:0,insuranceMinor:14375}),
  call(admin,editPath,{...input,revision:0,insuranceMinor:14500}),
 ]);
 assert.deepEqual(revisions.map(res=>res.statusCode).sort(),[200,409]);
 const typeChange=await call(admin,'/api/v1/admin/groups/'+linked.id+'/edit',{
  gtype:'Billing Group',code:'SV-LAB',name:'SV-LAB',parentId:null,active:true,
  opInc:null,ipInc:null,opDisc:null,ipDisc:null,revision:0,
 });
 assert.equal(expect(typeChange,409).code,'GROUP_USED_BY_SERVICES');
 const statusPath=path+'/'+created.id+'/status';
 expect(await call(admin,statusPath,{revision:1,active:false}),200);
 const query=new URLSearchParams({q:'Lab Review',classification:'lab',departmentId:department.id,active:'false'});
 const row=expect(await call(admin,path+'?'+query),200).items[0];
 assert.equal(row.id,created.id);
 assert.equal(row.groupId,linked.id);
 assert.equal(row.standardMinor,12550);
 assert.equal((await run.admin.query('SELECT count(*)::int AS n FROM his.service_tariff_revisions WHERE facility_id=$1 AND service_id=$2',['MAIN',created.id])).rows[0].n,0);
 assert.deepEqual(row.visitTypeIds,['VT1','VT2']);
 assert.equal(row.serviceCategory,'single');
 assert.equal(row.applicableGender,'Other');
 assert.equal(row.cptCode,'00123');
 assert.equal(row.sortOrder,7);
 assert.equal(row.autoProcessable,true);
 assert.equal(row.sendToPatient,true);
 assert.equal(row.isExternal,true);
 assert.equal(expect(await call(admin,path+'?classification=radiology&q=Lab+Review'),200).total,0);
 const tariffGroups=expect(await call(admin,path+'/tariff-groups'),200).items;
 assert.deepEqual(tariffGroups.map(g=>g.code),['GENERAL','DELUXE','AC']);
 const chosen=tariffGroups[0];
 expect(await call(admin,path+'/tariff-groups/availability',{groupIds:[chosen.id]}),200);
 assert.equal(expect(await call(admin,path+'/tariff-groups'),200).items[0].available,true);
 assert.equal((await call(reception,path+'/tariff-groups/availability',{groupIds:[chosen.id]})).statusCode,403);
 assert.equal((await call(other,path+'/tariff-groups/availability',{groupIds:[chosen.id]})).statusCode,409);
 assert.equal((await call(admin,path+'/tariff-groups/availability',{groupIds:[chosen.id,chosen.id]})).statusCode,400);
 assert.equal((await call(admin,path+'/tariff-groups',{code:'GENERAL',name:'Duplicate',sortOrder:1,active:true})).statusCode,409);
 const added=expect(await call(admin,path+'/tariff-groups',{code:'TEST',name:'Test group',sortOrder:4,active:true}),201);
 expect(await call(admin,path+'/tariff-groups/'+added.id,{code:'TEST',name:'Test group revised',sortOrder:4,active:false,revision:0}),200);
 assert.equal(expect(await call(admin,path+'/tariff-groups'),200).items.find(g=>g.id===added.id).active,false);
 const {rows:[audit]}=await run.admin.query(`SELECT
  (SELECT count(*)::int FROM his.z_tariff_groups WHERE actor_id='IT01' AND after->>'id'=$1) AS groups,
  (SELECT count(*)::int FROM his.z_facility_tariff_groups WHERE actor_id='IT01' AND after->>'tariff_group_id'=$2) AS mappings`,[added.id,chosen.id]);
 assert.deepEqual(audit,{groups:2,mappings:1});
 const role=expect(await call(admin,'/api/v1/admin/audit?source=his.services'),200).items;
 const events=role.filter(event=>event.after?.code===input.code);
 assert.deepEqual(events.map(e=>e.action).sort(),['INSERT','UPDATE','UPDATE']);
 assert.ok(events.every(e=>e.actorId==='IT01'));
 assert.equal(events.find(e=>e.action==='INSERT').after.standard_minor,12550);
 assert.equal(events.find(e=>e.action==='INSERT').after.cpt_code,'00123');
 assert.equal(events.find(e=>e.action==='INSERT').after.send_to_patient,true);
 const profile=expect(await call(admin,path,{...input,code:'SV-PROFILE',serviceCategory:'profile'}),201);
 assert.equal(expect(await call(admin,path+'?q=SV-PROFILE'),200).items[0].serviceCategory,'profile');
 const legacyClient={...input,code:'SV-PROFILE',revision:0};
 for(const field of ['serviceCategory','applicableGender','cptCode','sortOrder','autoProcessable','sendToPatient','isExternal']) delete legacyClient[field];
 expect(await call(admin,path+'/'+profile.id+'/edit',legacyClient),200);
 assert.equal(expect(await call(admin,path+'?q=SV-PROFILE'),200).items[0].serviceCategory,'profile');
 assert.equal((await call(admin,path,{...input,code:'SV-BAD',sortOrder:-1})).statusCode,400);
 const {rows:[stored]}=await run.admin.query('SELECT created_user_id,updated_user_id FROM his.services WHERE id=$1',[created.id]);
 assert.deepEqual(stored,{created_user_id:'IT01',updated_user_id:'IT01'});
 expect(await call(admin,statusPath,{revision:row.revision,active:true}),200);
 // A database-enforced audit failure must roll back both the service and its history.
 await run.admin.query("ALTER TABLE his.z_services ADD CONSTRAINT reject_service_audit_test CHECK (after->>'code'<>'SV-ROLLBACK')");
 assert.equal((await call(admin,path,{...input,code:'SV-ROLLBACK'})).statusCode,500);
 assert.equal(expect(await call(admin,path+'?q=SV-ROLLBACK'),200).total,0);
 // Place a result past the first page to detect filtering only the current page.
 await run.admin.query(`INSERT INTO his.services(facility_id,id,code,name,classification,standard_minor)
   SELECT 'MAIN','test-page-'||i,'PAGE-'||lpad(i::text,3,'0'),'Paging test','lab',100 FROM generate_series(1,55) i`);
 assert.equal(expect(await call(admin,path+'?q=PAGE-&classification=lab'),200).items.length,50);
 assert.equal(expect(await call(admin,path+'?q=PAGE-055&classification=lab'),200).items[0].code,'PAGE-055');
 assert.equal(expect(await call(admin,path+'?q=PAGE-&classification=lab&page=2'),200).items.length,5);
});
