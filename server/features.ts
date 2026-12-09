import { permissions } from './domain.js';

// One registration point for stable permission keys and their display labels.
export const patientChartPermission='ip.patient-chart.view';
export const administrationGroupPermissions={view:'admin.groups.view',write:'admin.groups.write'};
export const serviceCataloguePermissions={view:'admin.services.view',write:'admin.services.write',sharedWrite:'admin.services.shared-write'};
export const accountPermissions={
  groupsView:'finance.account-groups.view',groupsCreate:'finance.account-groups.create',groupsEdit:'finance.account-groups.edit',
  ledgersView:'finance.ledgers.view',ledgersCreate:'finance.ledgers.create',ledgersEdit:'finance.ledgers.edit',
  typesCreate:'finance.account-types.create',
};
const action = (key: string, label: string, delegable = true) => ({key,label,delegable});
const feature = (id: string, label: string, actions: ReturnType<typeof action>[]) => ({id,label,actions});

export const features = [
  {id:'dashboard',label:'Dashboard',features:[
    feature('dashboard.summary','Operational overview',[action(permissions.dashboardView,'View')]),
  ]},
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
  {id:'finance',label:'Finance',features:[
    feature('finance.account-groups','Account Group Master',[
      action(accountPermissions.groupsView,'View'),action(accountPermissions.groupsCreate,'Create'),action(accountPermissions.groupsEdit,'Edit'),
    ]),
    feature('finance.ledgers','Ledger Master',[
      action(accountPermissions.ledgersView,'View'),action(accountPermissions.ledgersCreate,'Create'),action(accountPermissions.ledgersEdit,'Edit'),
    ]),
    feature('finance.account-types','Account Types',[action(accountPermissions.typesCreate,'Create')]),
  ]},
  {id:'admin',label:'Administration',features:[
    feature('admin.services','Services & Tariff Master',[action(serviceCataloguePermissions.view,'View'),action(serviceCataloguePermissions.write,'Manage'),action(serviceCataloguePermissions.sharedWrite,'Edit shared identities')]),
    feature('admin.groups','Group Master',[action(administrationGroupPermissions.view,'View'),action(administrationGroupPermissions.write,'Manage')]),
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
