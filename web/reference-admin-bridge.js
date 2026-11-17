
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
const resource = '/admin/service-centers';
let staff, pending=false, listToken;
let centerTotals={enabled:0,all:0};
window.lucide={createIcons:options=>createIcons({icons,...options})};
const originalRender=render;
const allowedActions=new Set(['go','quickReg','toggleSidebar','openSwitchUser','mAdd','mEdit','mSave','mToggle','closeModal','set','openAudit','resetDemo','hospSettings','notif']);
const unavailable=()=>toast('Not connected in this release','','warn');
const visibleForm=()=>S.modal?.type==='master';

function decorate() {
  document.querySelectorAll('#modal .modal-card, #modal [role="dialog"]').forEach(el=>el.setAttribute('aria-label','Service center'));
  const sheet=document.querySelector('#modal [data-act=noop]');
  if (sheet && visibleForm()) {
    sheet.setAttribute('role','dialog');
    sheet.setAttribute('aria-label',S.modal.editId?'Edit service center':'Add service center');
    const status=sheet.querySelector('[data-path="S.form.active"]');
    if(status && S.modal.editId) {
      status.disabled=true;
      status.title='Use the switch in the table to change the status.';
    }
  }
  const grid=document.querySelector('[data-path="S.adm.tab"]')?.parentElement;
  if(grid) grid.setAttribute('aria-label','Administration masters');
  document.getElementById('gsearch')?.setAttribute('readonly','');
  document.querySelector('[data-bind="S.adm.q"]')?.setAttribute('aria-label','Search service centers');
  for(const field of MASTER[master].fields()) {
    document.querySelector('[data-bind="S.form.'+field[0]+'"]')?.setAttribute('aria-label',field[1]);
  }
  for(const button of document.querySelectorAll('[data-act="mToggle"]')) {
    const row=DB.serviceCenters.find(item=>item.id===button.dataset.id);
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
  if (!staff || !allowedActions.has(act) ||
      (act==='set' && !(path==='S.form.active' && visibleForm()))) {
    event.preventDefault();
    event.stopImmediatePropagation();
    if (act==='set' && path==='S.adm.tab' && val===master) return;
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
  try {
    let cursor='';
    const rows=[];
    do {
      const params=new URLSearchParams({q});
      if(cursor) params.set('after',cursor);
      const result=await api(resource+'?'+params);
      if(listToken!==token) return;
      centerTotals=result.totals;
      rows.push(...result.items);
      cursor=result.next;
    } while(cursor);
    DB.serviceCenters=rows.sort((a,b)=>position(a.code)-position(b.code));
    render();
  } catch(error) {
    if(listToken===token) toast('Could not load service centers',esc(error.message),'warn');
  }
}

const config=MASTER[master];
const originalRow=config.row;
config.row=row=>[...originalRow(row).slice(0,4),row.departments ? String(row.departments)+' · partial' : 'Pending',row.services ? String(row.services)+' · partial' : 'Pending'];
config.search=row=>[row.code,row.name,row.location].join(' ');
const writeAllowed=()=>staff.permissions.includes('admin.service-centers.write');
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
      S.formErr={...S.formErr,[error.code==='DUPLICATE_NAME'?'name':'code']:esc(error.message)};
      render();
    } else toast('Service center unchanged',esc(error.message),'warn');
    if(error.code==='CENTER_CHANGED') await refresh();
  } finally {pending=false;}
}
ACT.mSave=()=>{
  const {code,name,type,location,active,revision}=S.form;
  if(!code.trim()||!name.trim()) {
    S.formErr={code:code.trim()?'':'Required',name:name.trim()?'':'Required'};
    render();
    return;
  }
  const fields={code,name,type,location};
  const id=S.modal.editId;
  void write(id?resource+'/'+id+'/edit':resource,id?{...fields,revision}:{...fields,active},
    id?'Service center updated':'Service center created');
};
ACT.mToggle=({id})=>{
  const row=DB.serviceCenters.find(item=>item.id===id);
  if(row) void write(resource+'/'+id+'/status',{revision:row.revision,active:!row.active},
    row.active?'Service center deactivated':'Service center activated');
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
    const profile=curUser();
    profile.ename=staff.displayName;
    profile.name=staff.displayName;
    for(const role of userRoles()) role.name='IT Admin';
    S.route='admin';
    S.adm.tab=master;
    await refresh();
  }
} catch(error) {
  if(error.status===401) location.replace('/?signin=1#admin');
  else document.getElementById('boot').textContent='Administration could not load. Refresh to retry.';
}
