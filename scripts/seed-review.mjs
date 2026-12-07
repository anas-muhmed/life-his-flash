// Explicit, opt-in population of the existing finance review environment only.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import pg from 'pg';
import {seedReviewServices} from './seed-review-services.mjs';
const flags=process.argv.slice(2).join(' ');
const servicesOnly=flags==='--finance-review --services-only';
if(flags!=='--finance-review'&&!servicesOnly) throw new Error('Use --finance-review explicitly.');
const directory=new URL('../.finance-preview/',import.meta.url);
const pid=(await readFile(new URL('postgres/postmaster.pid',directory),'utf8')).split('\n');
assert.equal(pid[1],new URL('postgres',directory).pathname);
const config={host:'127.0.0.1',port:Number(pid[3]),user:'postgres',password:(await readFile(new URL('bootstrap-secret',directory),'utf8')).trim()};
const password=(await readFile(new URL('demo-password',directory),'utf8')).trim();
const url='http://127.0.0.1:4183/api/v1';
const key=value=>{const b=createHash('sha256').update('review-v1:'+value).digest().subarray(0,16);b[6]=(b[6]&15)|64;b[8]=(b[8]&63)|128;const h=b.toString('hex');return `${h.slice(0,8)}-${h.slice(8,12)}-${h.slice(12,16)}-${h.slice(16,20)}-${h.slice(20)}`;};
const report=[];
for(const [letter,size] of [['a',10],['b',6]]) {
 const database='pilot_hospital_'+letter, db=new pg.Client({...config,database});await db.connect();
 let cookie;
 async function call(path,body,idempotency) {
  const r=await fetch(url+path,{method:body===undefined?'GET':'POST',headers:{cookie,...(body===undefined?{}:{'content-type':'application/json'}),...(idempotency?{'idempotency-key':idempotency}:{})},body:body===undefined?undefined:JSON.stringify(body)});
  const data=await r.json(); if(!r.ok) throw new Error(`${database} ${path}: HTTP ${r.status} ${data.code??''}`);return data;
 }
 async function login(alias) {
  if(cookie)await fetch(url+'/auth/sign-out',{method:'POST',headers:{cookie}});
  const r=await fetch(url+'/auth/sign-in',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({login:alias+(letter==='b'?'-b':''),password})});assert.equal(r.status,200);cookie=r.headers.get('set-cookie').split(';')[0];
  const me=await call('/me');assert.equal(me.tenantId,'a0000000-0000-4000-8000-00000000000'+(letter==='a'?1:2));
 }
 const counts=async()=>{const out={}; for(const table of ['service_centers','departments','account_groups','ledgers','administration_groups','patients','op_visits','appointments','op_tokens','soap_templates','hospital_visit_types'])out[table]=Number((await db.query(`SELECT count(*) FROM his.${table}`)).rows[0].count);return out;};
 try {
  const identity=(await db.query('SELECT current_database() AS db,current_setting(\'data_directory\') AS directory,customer_id,ready FROM public.lifehis_customer_identity WHERE singleton')).rows[0];
  assert.equal(identity.db,database); assert.equal(identity.directory,pid[1]);assert.equal(identity.ready,true);assert.equal(identity.customer_id,'a0000000-0000-4000-8000-00000000000'+(letter==='a'?1:2));
  const before=await counts();
  const preserved=new Map();
  for(const table of ['service_centers','departments','account_groups','ledgers','administration_groups','patients','op_visits','appointments','soap_templates','hospital_visit_types']) {
   preserved.set(table,(await db.query(`SELECT id::text || ':' || coalesce(to_jsonb(t)->>'facility_id','') AS id,md5(row_to_json(t)::text) AS hash FROM his.${table} t`)).rows);
  }
  await login('it-admin');
  if(servicesOnly) {
   report.push({database,...await seedReviewServices(call,db,letter)});
   continue;
  }
  const label=letter.toUpperCase(),prefix='RV'+label;
  const centers=await call('/admin/service-centers');
  let center=centers.items.find(x=>x.code===prefix+'-DIAG');
  if(!center)center=await call('/admin/service-centers',{code:prefix+'-DIAG',name:`Demo ${label} Diagnostics`,type:'Laboratory & Diagnostics',location:`Synthetic ${label} building, First Floor`,active:true});
  const departments=await call('/admin/departments');
  if(!departments.items.some(x=>x.code===prefix+'-DIAG'))await call('/admin/departments',{code:prefix+'-DIAG',name:`Demo ${label} Diagnostic Support`,type:'Diagnostic',scId:center.id,hod:`Demo ${label} Lead`,active:true});
  if(!centers.items.some(x=>x.code===prefix+'-OLD'))await call('/admin/service-centers',{code:prefix+'-OLD',name:`Demo ${label} Archived Counter`,type:'Billing counter',location:'Synthetic closed counter',active:false});
  const chart=await call('/accounts/ledgers');
  async function ledger(root,code,name,type) {
   let item=chart.ledgers.find(x=>x.code===code);if(!item){item=await call('/accounts/ledgers',{groupId:chart.groups.find(g=>g.rootKind===root&&!g.parentId).id,typeId:chart.types.find(t=>t.name===type).id,code,name,active:true});chart.ledgers.push(item);}return item;
  }
  const income=await ledger('income',prefix+'-INC',`Demo ${label} Diagnostic Income`,'Income');
  const discount=await ledger('expense',prefix+'-DISC',`Demo ${label} Patient Discount`,'Expense');
  const groups=(await call('/admin/groups')).groups;
  async function group(code,name,gtype,parentId=null,active=true) {
   let item=groups.find(g=>g.code===code);if(!item){item=await call('/admin/groups',{code,name,gtype,parentId,active,opInc:income.id,ipInc:income.id,opDisc:discount.id,ipDisc:discount.id});groups.push(item);}return item;
  }
  await group(prefix+'-BILL',`Demo ${label} Diagnostic Charges`,'Billing Group');
  const service=await group(prefix+'-SVC',`Demo ${label} Laboratory Services`,'Service Group');
  await group(prefix+'-HAEM',`Demo ${label} Haematology`,'Service Group',service.id);
  await group(prefix+'-DRUG',`Demo ${label} Medicines`,'Drug Group');
  await group(prefix+'-OLD',`Demo ${label} Archived Services`,'Service Group',null,false);
  const visits=await call('/admin/configuration/visits');
  if(!visits.some(v=>v.code===prefix+'-REVIEW'))await call('/admin/configuration/visits',{code:prefix+'-REVIEW',name:`Demo ${label} Manual Review`,description:'Synthetic configuration example; no charging or eligibility rule',color:'slate',active:false,revision:0});
  const templates=await call('/admin/configuration/soap');
  const refs=await call('/admin/configuration/references');
  for(const [i,section] of ['Chief Complaints','History of Present Illness'].entries()) {
   const text=`Demo ${label} template: record the patient's reported concern. Synthetic training example only.`;
   if(!templates.some(t=>t.text===text&&t.section===section))await call('/admin/configuration/soap',{departmentId:refs.departments.find(d=>d.active&&d.name===`Demo ${label} Diagnostic Support`).id,consultantId:null,section,priority:i+1,text,isDefault:false,active:i===0,revision:0});
  }
  await login('reception');
  const options=await call('/op/registration-options'),schedule=await call('/op/schedule');
  const available=options.consultants.filter(c=>schedule.consultants.some(s=>s.id===c.id&&s.slots.length));
  assert.ok(available.length,'No available consultant: publish an approved schedule before seeding.');
  const patients=[];
  for(let i=0;i<size;i++) {
   const mobile='000'+(letter==='a'?'61':'62')+String(i).padStart(5,'0');
   const existing=await call('/patients/search',{term:mobile});
   let patient=existing.items[0];
   if(!patient){const consultant=available[i%available.length];const saved=await call('/patients/registrations',{firstName:'Demo',lastName:`${label} Patient ${String(i+1).padStart(2,'0')}`,mobile,age:22+i*3,sex:i%2?'Female':'Male',address:'Synthetic review data only',category:'General',departmentId:consultant.departmentId,consultantId:consultant.id,visitMode:'Walk-in'},key(database+':patient:'+i));patient=saved.patient;}
   patients.push(patient);
  }
  // Mutate only tokens belonging to this seed's clearly identified patients.
  const queue=await call('/op/queue');
  for(const [index,p] of patients.slice(0,2).entries()) {
   let token=queue.items.find(t=>t.uhid===p.uhid&&t.serviceDay===schedule.today);
   if(token?.status==='Waiting') {const action=index?'Skip':'Call';const changed=await call('/op/queue/actions',{tokenId:token.id,consultantId:token.consultantId,revision:token.revision,action},key(database+':'+schedule.today+':'+action)); if(!index)await call('/op/queue/actions',{tokenId:token.id,consultantId:token.consultantId,revision:changed.revision,action:'Done'},key(database+':'+schedule.today+':Done'));}
  }
  // Book one distinct future appointment, preserving any existing booking.
  const day=new Date(schedule.today+'T00:00:00Z');day.setUTCDate(day.getUTCDate()+1);
  const future=await call('/op/schedule?day='+day.toISOString().slice(0,10));
  const slots=future.consultants.flatMap(c=>c.slots).filter(s=>!s.booked);
  if(slots.length&&!future.appointments.some(a=>a.patientId===patients.at(-1).id))await call('/op/appointments',{patientId:patients.at(-1).id,slotId:slots[0].id},key(database+':appointment:'+future.day));
  await login('it-admin');
  const summary=await call('/dashboard/summary');
  const sql=(await db.query(`SELECT count(*)::int AS visits FROM his.op_visits WHERE facility_id='MAIN' AND service_day=$1`,[summary.day])).rows[0];assert.equal(sql.visits,summary.visits);
  const tokens=(await db.query(`SELECT count(*) FILTER(WHERE status='Waiting')::int AS waiting,count(*) FILTER(WHERE status='Done')::int AS completed FROM his.op_tokens WHERE facility_id='MAIN' AND service_day=$1`,[summary.day])).rows[0];
  assert.equal(tokens.waiting,summary.waiting); assert.equal(tokens.completed,summary.completed);
  assert.equal(summary.departments.reduce((total,d)=>total+d.visits,0),summary.visits);
  for(const [table,rows] of preserved) {
   const current=new Map((await db.query(`SELECT id::text || ':' || coalesce(to_jsonb(t)->>'facility_id','') AS id,md5(row_to_json(t)::text) AS hash FROM his.${table} t`)).rows.map(r=>[r.id,r.hash]));
   for(const row of rows)assert.equal(current.get(row.id),row.hash,`Existing ${table} record changed`);
  }
  const metadata=(await db.query(`SELECT count(*)::int AS records,count(*) FILTER(WHERE created_user IS NOT NULL AND created_date IS NOT NULL AND created_time IS NOT NULL AND created_ip IS NOT NULL)::int AS complete FROM his.administration_groups WHERE code LIKE $1`,[prefix+'-%'])).rows[0];
  assert.equal(metadata.records,metadata.complete);
  const history=(await db.query(`SELECT operation,count(*)::int AS count FROM his.z_administration_groups WHERE after->>'code' LIKE $1 GROUP BY operation`,[prefix+'-%'])).rows;
  assert.ok(history.some(r=>r.operation==='INSERT'&&r.count===5));
  assert.equal(Number((await db.query('SELECT count(*) FROM his.administration_groups WHERE code LIKE $1',[`RV${letter==='a'?'B':'A'}-%`])).rows[0].count),0);
  report.push({database,day:summary.day,before,after:await counts(),summary,metadata,history,existingRecordsUnchanged:true,otherHospitalDemoGroups:0});
 } finally {if(cookie)await fetch(url+'/auth/sign-out',{method:'POST',headers:{cookie}});await db.end();}
}
console.log(JSON.stringify(report,null,2));
if(process.env.LIFEHIS_SEED_EVIDENCE)await writeFile(process.env.LIFEHIS_SEED_EVIDENCE,JSON.stringify(report,null,2)+'\n');
