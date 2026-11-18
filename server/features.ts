// One registration point for stable permission keys and their display labels.
export const patientChartPermission='ip.patient-chart.view';
const action = (key: string, label: string, delegable = true) => ({key,label,delegable});
const feature = (id: string, label: string, actions: ReturnType<typeof action>[]) => ({id,label,actions});

export const features = [
  {id:'op', label:'OP Management', features:[
    feature('op.registration','OP Registration',[action('op.registration.view','View'),action('op.registration.create','Create'),action('patient.search','Search patients')]),
    feature('op.queue','Token Queue',[action('op.queue.view','View'),action('op.queue.manage','Manage')]),
    feature('op.appointments','OP Appointments',[
      action('op.appointments.view','View'),action('op.appointments.book','Create'),
      action('op.appointments.cancel','Cancel'),action('op.appointments.check-in','Check in'),
    ]),
  ]},
  {id:'ip',label:'IP Management',features:[
    feature('ip.patient-chart','Patient Chart',[action(patientChartPermission,'View')]),
  ]},
  {id:'admin',label:'Administration',features:[
    feature('admin.service-centers','Service Center Master',[action('admin.service-centers.view','View'),action('admin.service-centers.write','Manage')]),
    feature('admin.departments','Department Master',[action('admin.departments.view','View'),action('admin.departments.write','Manage')]),
    feature('admin.settings','Hospital Settings and configuration',[action('admin.configuration.manage','Manage',false)]),
    feature('admin.audit','Audit Log',[action('admin.audit.view','View',false)]),
    feature('admin.roles','Role Master and Employee Role Mapping',[action('admin.roles.manage','Manage',false)]),
    feature('admin.masters','Master overview',[action('admin.masters.view','View')]),
  ]},
];

const keys=features.flatMap(m=>m.features.flatMap(f=>f.actions.map(a=>a.key)));
if(new Set(keys).size!==keys.length) throw new Error('Duplicate registered permission key');
const canDelegate=new Set(features.flatMap(m=>m.features.flatMap(f=>f.actions.filter(a=>a.delegable).map(a=>a.key))));
export const delegableKeys=(own: string[])=>own.filter(key=>canDelegate.has(key));
