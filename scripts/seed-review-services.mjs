import assert from 'node:assert/strict';

const examples={
  consultation:['General consultation','Specialist review','Follow-up consultation','Preoperative assessment','Cardiology consultation','Continuity of care review'],
  lab:['Complete blood count','Liver function panel','Lipid profile','Thyroid panel','Renal function panel','Haematology profile with differential and peripheral smear review'],
  surgery:['Minor procedure theatre service','Day surgery theatre service','Wound exploration','Surgical dressing procedure','Hernia theatre service','Endoscopic theatre service'],
  radiology:['Chest X-ray','Abdominal ultrasound','Plain CT head','Knee MRI','Digital mammography','Doppler ultrasound'],
  general:['Registration desk service','Nursing assessment','Dressing change','Medical records copy','Procedure room use','Observation unit service'],
  package:['Preventive screening package','Cardiac review package','Annual health review package','Executive health screening package','Senior wellness package','Day care package'],
};

export async function seedReviewServices(call,db,letter) {
  const label=letter.toUpperCase();
  const prefix='DEMO-'+label+'-SVC-';
  const otherPrefix='DEMO-'+(letter==='a'?'B':'A')+'-SVC-';
  const {departments,centers,groups}=await call('/admin/services/options');
  const activeCenters=new Set(centers.filter(c=>c.active).map(c=>c.id));
  const clinical=departments.filter(d=>d.active&&activeCenters.has(d.centerId)&&!d.name.startsWith('Demo'));
  const diagnostic=departments.find(d=>d.active&&d.name===`Demo ${label} Diagnostic Support`&&activeCenters.has(d.centerId));
  assert.ok(diagnostic&&clinical.length,'Run the existing review seed first to install synthetic master references.');
  const labGroup=groups.find(g=>g.active&&g.name===`Demo ${label} Laboratory Services`);
  const catalogue=()=>call('/admin/services?'+new URLSearchParams({q:prefix}));
  const snapshot=async()=> (await db.query('SELECT facility_id,id,to_jsonb(s) AS entry FROM his.services s ORDER BY facility_id,id')).rows;
  const existing=await snapshot();
  const present=new Set((await catalogue()).items.map(row=>row.code));
  let created=0;
  for(const [category,names] of Object.entries(examples)) {
    for(const [index,name] of names.slice(0,letter==='a'?6:4).entries()) {
      const code=prefix+category.slice(0,3).toUpperCase()+'-'+(index+1);
      if(present.has(code)) continue;
      const department=['lab','radiology'].includes(category)?diagnostic:clinical[index%clinical.length];
      const standardMinor=35000+index*12575+(letter==='b'?5000:0)+(category==='surgery'?200000:0);
      await call('/admin/services',{code,name:`Demo ${label} · ${name}`,classification:category,
        departmentId:department.id,centerId:department.centerId,groupId:category==='lab'?(labGroup?.id??null):null,
        standardMinor,insuranceMinor:index%3?standardMinor+10000:null,gstPercent:0,active:index!==names.length-1&&!(letter==='b'&&index===3)});
      created++;
    }
  }
  const after=await snapshot();
  const entries=new Map(after.map(row=>[row.facility_id+':'+row.id,row.entry]));
  for(const row of existing) assert.deepEqual(entries.get(row.facility_id+':'+row.id),row.entry);
  const {items,total}=await catalogue();
  const counts=Object.fromEntries(Object.keys(examples).map(key=>[key,items.filter(row=>row.classification===key).length]));
  assert.equal(total,letter==='a'?36:24);
  assert.equal((await call('/admin/services?'+new URLSearchParams({q:otherPrefix}))).total,0);
  const {rows:[audit]}=await db.query(`SELECT count(*)::int AS inserts,count(actor_id)::int AS attributed
    FROM his.z_services WHERE facility_id='MAIN' AND operation='INSERT' AND after->>'code' LIKE $1`,[prefix+'%']);
  assert.equal(audit.inserts,total);
  assert.equal(audit.attributed,total);
  return {created,total,counts,active:items.filter(row=>row.active).length,audit,previousRowsPreserved:existing.length,
    oppositeHospitalMatches:0};
}
