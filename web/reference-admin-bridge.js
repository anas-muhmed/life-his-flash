
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-500.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/inter/latin-700.css';
import '@fontsource/jetbrains-mono/latin-500.css';
import './admin.css';
import {createIcons,icons} from 'lucide';
import {api,setApiStaff} from '../http.js';

const master = 'Service Center Master';
const order=['SC-OPD','SC-CAS','SC-LAB','SC-RAD','SC-IPB','SC-PHA','SC-CSB','SC-EXE'];
const position=code=>order.includes(code)?order.indexOf(code):order.length;
const departmentMaster='Department Master';
const masters={
  [master]:{resource:'/admin/service-centers',permission:'admin.service-centers'},
  [departmentMaster]:{resource:'/admin/departments',permission:'admin.departments'},
};
const currentMaster=()=>masters[S.adm.tab];
const currentConfig=()=>MASTER[S.adm.tab];
const rowsForMaster=()=>DB[currentConfig().coll];
const available=tab=>Object.hasOwn(masters,tab) && staff.permissions.includes(masters[tab].permission+'.view');
let staff, pending=false, listToken;
let centerTotals={enabled:0,all:0};
window.lucide={createIcons:options=>createIcons({icons,...options})};
const originalRender=render;
const allowedActions=new Set(['go','quickReg','toggleSidebar','openSwitchUser','mAdd','mEdit','mSave','mToggle','closeModal','set','openAudit','resetDemo','hospSettings','notif']);
const unavailable=()=>toast('Not connected in this release','','warn');
const visibleForm=()=>S.modal?.type==='master';

function decorate() {
  const sheet=document.querySelector('#modal [data-act=noop]');
  if (sheet && visibleForm()) {
    sheet.setAttribute('role','dialog');
    sheet.setAttribute('aria-label',(S.modal.editId?'Edit ':'Add ')+currentConfig().noun);
    const status=sheet.querySelector('[data-path="S.form.active"]');
    if(status && S.modal.editId && S.adm.tab===master) {
      status.disabled=true;
      status.title='Use the switch in the table to change the status.';
    }
  }
  const grid=document.querySelector('[data-path="S.adm.tab"]')?.parentElement;
  if(grid) grid.setAttribute('aria-label','Administration masters');
  document.getElementById('gsearch')?.setAttribute('readonly','');
  document.querySelector('[data-bind="S.adm.q"]')?.setAttribute('aria-label','Search '+currentConfig().noun+'s');
  for(const field of currentConfig().fields()) {
    document.querySelector('[data-bind="S.form.'+field[0]+'"]')?.setAttribute('aria-label',field[1]);
  }
  for(const button of document.querySelectorAll('[data-act="mToggle"]')) {
    const row=rowsForMaster().find(item=>item.id===button.dataset.id);
    if (!row) continue;
    button.setAttribute('role','switch');
    button.setAttribute('aria-label',row.name+' active');
    button.setAttribute('aria-checked',String(row.active));
  }
  for(const [action,label] of [['openAudit','Audit log'],['resetDemo','Reset demo data'],['hospSettings','Hospital settings']]) {
    document.querySelector('[data-act="'+action+'"]')?.setAttribute('title',label+' · unavailable in this release');
  }
}

render=()=>{
  if (!staff) return;
  originalRender();
  decorate();
};
saveDB=()=>{};
navBadge=()=>0;
go=route=>{ if (route!=='admin') location.assign('/#'+route); };

document.addEventListener('click',event=>{
  const button=event.target.closest('[data-act]');
  if (!button) return;
  const {act,path,val}=button.dataset;
  if(staff && act==='set' && path==='S.adm.tab' && available(val)) {
    event.preventDefault();
    event.stopImmediatePropagation();
    if(!pending && S.adm.tab!==val) {
      clearTimeout(searchTimer);
      S.adm.tab=val;
      S.adm.q='';
      S.modal=null;
      DB[currentConfig().coll]=[];
      centerTotals={enabled:0,all:0};
      const url=new URL(location.href);
      if(val===departmentMaster) url.searchParams.set('master','departments');
      else url.searchParams.delete('master');
      history.replaceState(null,'',url);
      render();
      void refresh();
    }
    return;
  }
  if (!staff || !allowedActions.has(act) ||
      (act==='set' && !(path==='S.form.active' && visibleForm()))) {
    event.preventDefault();
    event.stopImmediatePropagation();
    if (staff) unavailable();
  }
},true);
document.addEventListener('input',event=>{
  if (event.target.dataset.bind==='S.adm.q') {
    event.stopImmediatePropagation();
    S.adm.q=event.target.value;
    clearTimeout(searchTimer);
    searchTimer=setTimeout(()=>void refresh(),180);
  }
},true);
let searchTimer;
window.addEventListener('his-session-invalid',()=>location.replace('/?signin=1#admin'));

async function refresh() {
  const token=Symbol();
  listToken=token;
  const q=S.adm.q.trim();
  const {resource}=currentMaster();
  const department=S.adm.tab===departmentMaster;
  try {
    let cursor='';
    const rows=[];
    do {
      const params=new URLSearchParams({q});
      if(cursor) params.set('after',cursor);
      const result=await api(resource+'?'+params);
      if(listToken!==token) return;
      centerTotals=result.totals;
      if(department) DB.serviceCenters=result.centers.sort((a,b)=>position(a.code)-position(b.code));
      rows.push(...result.items);
      cursor=result.next;
    } while(cursor);
    if(department) DB.departments=rows;
    else DB.serviceCenters=rows.sort((a,b)=>position(a.code)-position(b.code));
    render();
  } catch(error) {
    if(listToken===token) toast('Could not load '+currentConfig().noun+'s',esc(error.message),'warn');
  }
}

const config=MASTER[master];
const originalRow=config.row;
config.row=row=>[...originalRow(row).slice(0,4),row.departments ? String(row.departments)+' · partial' : 'Pending',row.services ? String(row.services)+' · partial' : 'Pending'];
config.search=row=>[row.code,row.name,row.location].join(' ');
const department=MASTER[departmentMaster];
const departmentRow=department.row;
department.row=row=>{
  const cells=departmentRow(row).slice(0,5);
  if(!row.type) cells[2]='Pending';
  if(!row.scId) cells[3]='Pending';
  return [...cells,row.staffCount,'Pending'];
};
department.search=row=>[row.code,row.name,row.hod,row.centerName].join(' ');
department.blank=()=>({code:'',name:'',type:'Clinical',scId:DB.serviceCenters.find(c=>c.active)?.id??'',hod:'',active:true});
const originalDepartmentFields=department.fields;
department.fields=()=>originalDepartmentFields().map(field=>{
  if(field[0]==='scId') return [...field.slice(0,3),()=>[['','Select service center'],...field[3]()]];
  if(field[0]==='type' && S.modal?.editId && !S.form.type) return [...field.slice(0,3),[['','Select department type'],...field[3]]];
  return field;
});
const writeAllowed=()=>staff.permissions.includes(currentMaster().permission+'.write');
const originalAdd=ACT.mAdd,originalEdit=ACT.mEdit;
ACT.mAdd=()=>writeAllowed()?originalAdd():unavailable();
ACT.mEdit=data=>writeAllowed()?originalEdit(data):unavailable();

async function write(path,body,message) {
  if(pending||!writeAllowed()) return;
  pending=true;
  try {
    await api(path,{body});
    closeModal();
    await refresh();
    toast(message,'');
  } catch(error) {
    if(visibleForm()) {
      S.formErr={...S.formErr,[error.code==='DUPLICATE_NAME'?'name':error.code==='DEPARTMENT_CENTER_UNAVAILABLE'?'scId':'code']:esc(error.message)};
      render();
    } else toast(currentConfig().noun+' unchanged',esc(error.message),'warn');
    if(['CENTER_CHANGED','DEPARTMENT_CHANGED'].includes(error.code)) await refresh();
  } finally {pending=false;}
}
ACT.mSave=()=>{
  const {code,name,type,location,active,revision,scId,hod}=S.form;
  const isDepartment=S.adm.tab===departmentMaster;
  const {resource}=currentMaster();
  if(isDepartment && (!scId || !type)) {
    S.formErr={...S.formErr,scId:scId?'':'Required',type:type?'':'Required'};
    render();
    return;
  }
  if(!code.trim()||!name.trim()) {
    S.formErr={code:code.trim()?'':'Required',name:name.trim()?'':'Required'};
    render();
    return;
  }
  const fields=isDepartment?{code,name,type,scId,hod,active}:{code,name,type,location};
  const id=S.modal.editId;
  void write(id?resource+'/'+id+'/edit':resource,id?{...fields,revision}:{...fields,active},
    currentConfig().noun+(id?' updated':' created'));
};
ACT.mToggle=({id})=>{
  const row=rowsForMaster().find(item=>item.id===id);
  const {resource}=currentMaster();
  if(row) void write(resource+'/'+id+'/status',{revision:row.revision,active:!row.active},
    currentConfig().noun+(row.active?' deactivated':' activated'));
};
ACT.openAudit=ACT.resetDemo=ACT.hospSettings=ACT.notif=unavailable;
ACT.quickReg=()=>go('op');
ACT.openSwitchUser=async()=>{
  try {await api('/auth/sign-out',{method:'POST'});location.replace('/?signin=1#admin');}
  catch(error){toast('Could not sign out',esc(error.message),'warn');}
};

try {
  staff=await api('/me');
  if(!staff.permissions.includes('admin.service-centers.view')) location.replace('/?overview=1#admin');
  else {
    setApiStaff(staff);
    DB=seedDB();
    DB.patients=[];
    DB.serviceCenters=[];
    DB.departments=[];
    const profile=curUser();
    profile.ename=staff.displayName;
    profile.name=staff.displayName;
    for(const role of userRoles()) role.name='IT Admin';
    S.route='admin';
    S.adm.tab=new URL(location.href).searchParams.get('master')==='departments' && available(departmentMaster)?departmentMaster:master;
    await refresh();
  }
} catch(error) {
  if(error.status===401) location.replace('/?signin=1#admin');
  else document.getElementById('boot').textContent='Administration could not load. Refresh to retry.';
}
