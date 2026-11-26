import assert from 'node:assert/strict';
import test from 'node:test';
import {startLocal, signIn} from '../scripts/local-runtime.mjs';

const cap='/ip/patient-chart/capability';
const access='/admin/access';
const conf='/admin/configuration';

test('registered features stay denied until a scoped role grant; revocation and guarded administration are audited',async t=>{
  const run=await startLocal();
  t.after(()=>run.stop());
  const [admin,reception,observer,branch]=await Promise.all(
    ['it.admin','reception.one','queue.viewer','branch.it'].map(alias=>signIn(run.url,run.staff,alias)));
  const request=async (session,path,body)=>{
    const response=await fetch(run.url+'/api/v1'+path,{method:body?'POST':'GET',
      headers:{cookie:session,...(body?{'content-type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});
    return {status:response.status,data:await response.json()};
  };
  assert.equal((await request(reception,cap)).status,403);
  assert.equal((await request(admin,cap)).status,403);
  assert.equal((await request(observer,'/dashboard/summary')).status,403);
  assert.equal((await request(observer,access)).status,403);
  const registry=(await request(admin,access)).data;
  const chart=registry.modules.find(row=>row.id==='ip').features.find(row=>row.label==='Patient Chart');
  assert.deepEqual(chart.actions.map(item=>item.key),['ip.patient-chart.view']);
  const role={name:'Chart tester',description:'Synthetic capability',active:true,permissions:['ip.patient-chart.view']};
  assert.equal((await request(admin,access+'/roles',{...role,permissions:['company.superadmin']})).status,403);
  const created=await request(admin,access+'/roles',role);
  assert.equal(created.status,200);
  const {id}=created.data;
  assert.equal((await request(admin,access+'/roles',role)).status,409);
  assert.equal((await request(branch,access+'/roles/'+id,{...role,revision:0})).status,403);
  assert.equal((await request(admin,'/superadmin/patients')).status,403);
  assert.equal((await fetch(run.url+'/superadmin',{headers:{cookie:admin}})).status,403);
  const mapping={employeeId:'REC01',roleId:id,assigned:true};
  assert.equal((await request(admin,access+'/mapping',{...mapping,employeeId:'IT01'})).status,403);
  assert.equal((await request(admin,access+'/mapping',mapping)).status,200);
  assert.equal((await request(admin,access+'/mapping',mapping)).status,200);
  assert.equal((await request(reception,cap)).status,200);
  assert.equal((await request(observer,cap)).status,403);
  const unchanged=(await request(admin,access)).data;
  assert.deepEqual(unchanged.modules,registry.modules);
  assert.equal(unchanged.employees.find(e=>e.id==='REC01').roleIds.filter(key=>key===id).length,1);
  assert.equal((await request(admin,access+'/roles/'+id,{...role,active:false,revision:0})).status,200);
  assert.equal((await request(reception,cap)).status,403);
  assert.equal((await request(admin,access+'/roles/'+id,{...role,active:true,revision:1})).status,200);
  assert.equal((await request(reception,cap)).status,200);
  assert.equal((await request(admin,access+'/roles/'+id,{...role,permissions:[],revision:2})).status,200);
  assert.equal((await request(reception,cap)).status,403);
  assert.equal((await request(admin,access+'/mapping',{...mapping,assigned:false})).status,200);
  assert.equal((await request(reception,'/admin/audit')).status,403);
  const audit=(await request(admin,'/admin/audit?source=his.role_permissions')).data.items;
  assert.ok(audit.some(row=>row.action==='DELETE' && row.prior.permission==='ip.patient-chart.view' && row.actorId==='IT01'));
  assert.equal((await request(branch,'/admin/audit?source=his.role_permissions')).data.items.length,0);
  const histories=(await run.admin.query("SELECT operation FROM his.z_employee_roles WHERE record_id->>'role_id'=$1 ORDER BY event_id",[id])).rows;
  assert.deepEqual(histories.map(x=>x.operation),['INSERT','DELETE']);
});

test('approved configuration and stricter master edits persist without changing established rules',async t=>{
  const run=await startLocal();
  t.after(()=>run.stop());
  const [admin,reception]=await Promise.all(['it.admin','reception.one'].map(alias=>signIn(run.url,run.staff,alias)));
  const request=async (path,body,cookie=admin)=>{
    const response=await fetch(run.url+'/api/v1'+path,{method:body?'POST':'GET',
      headers:{cookie,...(body?{'content-type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});
    return {status:response.status,data:await response.json()};
  };
  const report=await request(conf+'/settings');
  assert.equal(report.data.followUpDays,14);
  assert.equal((await request(conf+'/settings',{followUpDays:365,revision:0})).status,200);
  assert.equal((await request(conf+'/settings',{followUpDays:1,revision:0})).status,409);
  assert.equal((await request(conf+'/settings',{followUpDays:366,revision:1})).status,400);
  assert.equal((await request(conf+'/settings',{displayName:'Synthetic Hospital',revision:1})).status,200);
  assert.equal((await request(conf+'/settings',undefined,reception)).status,403);
  const staff=(await request('/me',undefined,reception)).data;
  assert.equal(staff.hospitalName,'Synthetic Hospital');
  assert.equal(staff.facilityName,'Ernakulam · Main Campus');
  const branch=await signIn(run.url,run.staff,'branch.reception');
  const branchStaff=(await request('/me',undefined,branch)).data;
  assert.equal(branchStaff.hospitalName,branchStaff.facilityName);
  assert.notEqual(branchStaff.hospitalName,staff.hospitalName);
  const visits=(await request(conf+'/visits')).data;
  assert.equal(visits.length,3);
  const {id,code,name,description,color,revision}=visits[0];
  assert.equal((await request(conf+'/visits',{id,code,name,description,color,revision,active:false})).status,409);
  const manual=await request(conf+'/visits',{code:'TEL',name:'Teleconsultation review',description:'Manual test',color:'violet',active:true,revision:0});
  assert.equal(manual.status,200);
  const doc={departmentId:'D02',consultantId:'DR01',section:'Chief Complaints',priority:1,text:'Synthetic summary',isDefault:true,active:true,revision:0};
  assert.equal((await request(conf+'/soap',doc)).status,200);
  assert.equal((await request(conf+'/soap',{...doc,departmentId:'D01'})).status,400);
  assert.equal((await request(conf+'/soap',{...doc,text:'Another test'})).status,200);
  assert.equal((await request(conf+'/soap')).data.filter(row=>row.isDefault).length,1);
  const cmp=(await request(conf+'/schedule')).data;
  assert.equal((await request(conf+'/schedule',{consultantId:'DR01',weekdays:[0,1,2,3,4,5,6],morningStart:'09:00',morningTokens:5,
    eveningStart:null,eveningTokens:0,slotMinutes:15,revision:0})).status,200);
  const date=cmp.window.last;
  const keys=['MAIN','DR01',date];
  await run.admin.query('DELETE FROM his.schedule_slots WHERE facility_id=$1 AND consultant_id=$2 AND service_day=$3',keys);
  await run.admin.query('DELETE FROM his.consultant_days WHERE facility_id=$1 AND consultant_id=$2 AND service_day=$3',keys);
  const command={consultantId:'DR01',date,operation:'publish'};
  assert.equal((await request(conf+'/schedule/day',command)).status,200);
  assert.equal((await request(conf+'/schedule/day',command)).status,409);
  assert.deepEqual((await run.admin.query('SELECT slot_time::text FROM his.schedule_slots WHERE facility_id=$1 AND consultant_id=$2 AND service_day=$3 ORDER BY slot_time',keys)).rows.map(r=>r.slot_time),
    ['09:00:00','09:15:00','09:30:00','09:45:00','10:00:00']);
  assert.equal((await request(conf+'/schedule/day',{...command,operation:'leave'})).status,200);
  assert.equal((await request(conf+'/schedule/day',{...command,operation:'open'})).status,200);

  await run.admin.query(`INSERT INTO his.appointments(facility_id,patient_id,consultant_id,service_day,slot_id,booking_key,booked_by)
    SELECT 'MAIN',p.id,'DR01',$1,s.id,gen_random_uuid(),'REC01'
    FROM his.patients p,his.schedule_slots s
    WHERE p.facility_id='MAIN' AND s.facility_id='MAIN' AND s.consultant_id='DR01' AND s.service_day=$1 LIMIT 1`,[date]);
  assert.equal((await request(conf+'/schedule/day',{...command,operation:'leave'})).status,409);
  const patientAudit=(await request('/admin/audit?source=his.patients')).data.items;
  assert.ok(patientAudit.length>0);
  assert.ok(patientAudit.every(row=>row.prior===null&&row.after===null&&!JSON.stringify(row).includes('uhid')));

  const centers='/admin/service-centers';
  const center={code:'SC_NEWS',name:'Invalid new code',type:'Radiology / Imaging',location:'',active:true};
  assert.equal((await request(centers,center)).status,400);
  assert.equal((await request(centers,{...center,code:'SC-NEWS'})).status,201);
  const [legacy]=(await run.admin.query("INSERT INTO his.service_centers(facility_id,code,name,type) VALUES('MAIN','SC_IMG','Legacy Code','Diagnostic') RETURNING id,revision")).rows;
  assert.equal((await request(centers+'/'+legacy.id+'/edit',{...center,code:'SC_IMG',name:'Preserved code',revision:legacy.revision})).status,200);
  assert.equal((await request(centers+'/'+legacy.id+'/edit',{...center,code:'SC_OTHER',revision:legacy.revision+1})).status,400);
  const centerAudit=(await request('/admin/audit?source=his.service_centers')).data.items;
  const edit=centerAudit.find(row=>row.after?.name==='Preserved code');
  assert.equal(edit.actorId,'IT01');
  assert.deepEqual(edit.prior,{code:'SC_IMG',name:'Legacy Code',type:'Diagnostic',active:true,location:''});
  assert.deepEqual(edit.after,{code:'SC_IMG',name:'Preserved code',type:'Radiology / Imaging',active:true,location:''});
  assert.equal(centerAudit.find(row=>row.after?.name==='Invalid new code').prior,null);
  const audit=(await request('/admin/audit?source=his.soap_templates')).data.items;
  assert.ok(audit.some(row=>row.actorId==='IT01'));
  assert.ok(audit.every(row=>!JSON.stringify(row).includes('Synthetic summary')));
});
