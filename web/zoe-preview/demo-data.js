const units = [
  ['card','Cardiology','Outpatient Centre'],
  ['lab','Pathology','Diagnostics Wing'],
  ['ortho','Orthopaedics','Surgical Centre'],
  ['img','Radiology','Imaging Centre'],
  ['ward','General Medicine','Main Hospital'],
];
const entries = [
  ['consultation',0,'Cardiology consultation|Follow-up consultation|ECG review'],
  ['lab',1,'Complete blood count|Lipid profile|Liver function panel|Thyroid profile|Fasting glucose'],
  ['surgery',2,'Day surgery theatre|Minor procedure|Wound closure'],
  ['radiology',3,'Chest X-ray|Ultrasound abdomen|MRI knee|CT head'],
  ['general',4,'Inpatient observation|Dressing and review|Nursing assessment|Day bed'],
  ['package',0,'Cardiac screening package|Pre-operative assessment'],
];
export const hospitals = ['Aster Demo Hospital','Cedar Demo Hospital'];
export const departments = units.map(([id,name])=>({id,name,centerId:id,active:true}));
export const centers = units.map(([id,,name])=>({id,name,active:true}));

export function seed(hospitalIndex) {
  return entries.flatMap(([classification,unit,names],category)=>names.split('|').map((name,index)=>({
    id:`demo-${category}-${index}`,
    code:`${classification.slice(0,3).toUpperCase()}-${String(101+index).padStart(3,'0')}`,
    name,classification,departmentId:departments[unit].id,centerId:centers[unit].id,
    departmentName:departments[unit].name,centerName:centers[unit].name,
    standardMinor:(500+category*350+index*175+hospitalIndex*100)*100,
    insuranceMinor:index%2===0?(450+category*350+index*175+hospitalIndex*100)*100:null,
    gstPercent:0,active:!(unit===4&&index===2),revision:1,
  })));
}
