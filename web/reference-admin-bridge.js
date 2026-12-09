import {categoryFilter} from '../category-filter.js';
// Connected v16 Administration. Prototype renders the layout. All active writes
// use verified staff APIs; prototype actions outside the approved set are blocked.
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-500.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/inter/latin-700.css';
import '@fontsource/jetbrains-mono/latin-500.css';
import './admin.css';
import '../zoe-brand.css';
import {beginAuroraLoading,logoMark,productName} from '../zoe-brand.js';
import {createIcons,icons} from 'lucide';
import {api,setApiStaff} from '../http.js';
import {installServiceCatalogue,serviceMaster,tariffGroupMaster} from '../service-catalogue.js';
import '../service-catalogue.css';
import {installAdministrationViews} from '../administration-views.js';

const centerMaster='Service Center Master', departmentMaster='Department Master';
const groupMaster='Group Master';
const tariffCategory=ADM_CATS.find(category=>category.k==='fin');
const tariffMasterItem={l:tariffGroupMaster,i:'tags',meta:()=> 'Facility group definitions and availability'};
tariffCategory.items.push(tariffMasterItem);
ADM_ITEMS.push({...tariffMasterItem,cat:tariffCategory});
const groupPath='/admin/groups';
const masters={
  [centerMaster]:{path:'/admin/service-centers',permission:'admin.service-centers',slug:'service-centers'},
  [departmentMaster]:{path:'/admin/departments',permission:'admin.departments',slug:'departments'},
};
const delegated=new Set(['Store Master','Consultation Charge Tariff','Employee Master']);
const configuration=new Set(['Visit Type Master','Follow-up Duration Config','SOAP Master','OPD Scheduling Master','Hospital Settings']);
const canView=tab=>masters[tab]?staff.permissions.includes(masters[tab].permission+'.view'):
  [serviceMaster,tariffGroupMaster].includes(tab)?staff.permissions.includes('admin.services.view'):
  tab===groupMaster?staff.permissions.includes('admin.groups.view'):
  configuration.has(tab)?staff.permissions.includes('admin.configuration.manage'):
  tab==='Audit Log'?staff.permissions.includes('admin.audit.view'):
  tab==='Role Master & Employee Role Map' && staff.permissions.includes('admin.roles.manage');
const config=()=>MASTER[S.adm.tab];
const canWrite=()=>staff.permissions.includes(masters[S.adm.tab]?.permission+'.write');
const staffChannel=new BroadcastChannel('lifehis.staff-session');
let staff,pending=false,refreshToken;
let adminLoaded=false,searchTimer;
const blocked=()=>toast('Not connected in this release','','warn');
const batchAccessDenied=()=>toast('Permission denied','Your staff role cannot access this feature.','warn');
const originalRender=render,originalFeatureBody=admFeatureBody;
const originalAdd=ACT.mAdd,originalEdit=ACT.mEdit;
const groupMasterView=installGroupMaster({
  canWrite:()=>staff?.permissions.includes('admin.groups.write'),
  save:(form,entry)=>mutate(form.id?groupPath+'/'+form.id+'/edit':groupPath,
    form.id?{...entry,revision:form.revision}:entry,async()=>{
      await loadGroups();
      groupMasterView.afterSave(entry.gtype);
    },form.id?'Group updated':'Group created'),
});
const groupOpen=()=>staff&&S.adm.tab===groupMaster&&canView(groupMaster);
window.lucide={createIcons:options=>createIcons({icons,...options})};

function availableCenterAreas(value) {
  return value && !SC_TYPES.includes(value)?[...SC_AREAS,['Legacy classification',[[value,'building','slate']]]]:SC_AREAS;
}

saveDB=()=>{};
navBadge=()=>0;
// Keep the v16 navigation entry visible while denying the company screen.
canRoute=()=>true;
SCREENS.superadmin=()=>noAccess();
NAV.splice(NAV.findIndex(item=>item.id==='admin'),0,{
  id:'accounts',label:'Accounts',sub:'Account groups and ledgers',icon:'book-open-text',sec:'Finance',
});
admOk=()=>true;
go=route=>{
  if(route==='superadmin') toast('Permission denied','Company Super Admin requires a separate company operator sign-in.','warn');
  else if(route==='admin') void openFeature(null);
  else location.assign('/#'+route);
};
const center=MASTER[centerMaster],department=MASTER[departmentMaster];
MASTER[groupMaster].desc='Billing, service and drug groups in this facility, with OP / IP ledger mappings.';
const centerRow=center.row,departmentRow=department.row;
center.row=row=>{
  const cells=centerRow({...row,storeIds:[]});
  cells[3]='Catalog pending';
  cells[4]=row.departments?String(row.departments)+' · partial':'Pending';
  cells[5]=row.services?String(row.services)+' · partial':'Pending';
  return cells;
};
department.row=row=>{
  const cells=departmentRow({...row,storeIds:[]});
  if(!row.type) cells[2]='Pending';
  if(!row.scId) cells[3]='Pending';
  cells[4]='Catalog pending';
  cells[6]=row.staffCount;
  cells[7]='Pending';
  return cells;
};
const legacyDeptFields=department.fields;
department.fields=()=>legacyDeptFields().filter(field=>field[0]!=='type');
let previewMappings=[];
const prototypeStores=seedDB().stores.filter(store=>store.active);
function departmentStorePreview(picker) {
  const box=picker.parentElement;
  box.innerHTML=`<div class="text-sm font-medium text-slate-700">Store mapping <span class="text-xs font-normal text-amber-700">· Prototype preview — not saved</span></div>
    <p class="mt-1 text-xs text-slate-500">Sample stores only. Store Master integration is pending; mappings here are discarded when you close the form.</p>
    <div class="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-[minmax(0,2fr)_1fr_1fr_auto] sm:items-end">
      <label class="text-xs text-slate-600">Store<select aria-label="Preview store" class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-2 text-sm"><option value="">Select a store…</option>${prototypeStores.map(store=>`<option value="${esc(store.id)}">${esc(store.name)} · ${esc(store.code)}</option>`).join('')}</select></label>
      <label class="text-xs text-slate-600">From Time<input aria-label="Preview From Time" type="time" class="mt-1 w-full rounded-lg border border-slate-200 px-2 py-2 text-sm"></label>
      <label class="text-xs text-slate-600">To Time<input aria-label="Preview To Time" type="time" class="mt-1 w-full rounded-lg border border-slate-200 px-2 py-2 text-sm"></label>
      <button type="button" class="rounded-lg bg-teal-700 px-3 py-2 text-sm font-semibold text-white" data-preview-add>Add</button></div>
    <p data-preview-error role="status" class="mt-1 text-xs text-rose-700"></p>
    <div data-preview-rows class="mt-2"></div>`;
  const select=box.querySelector('select'),from=box.querySelector('[aria-label="Preview From Time"]'),to=box.querySelector('[aria-label="Preview To Time"]'),error=box.querySelector('[data-preview-error]');
  const draw=()=>{box.querySelector('[data-preview-rows]').innerHTML=previewMappings.length?`<div class="overflow-x-auto"><table class="w-full text-left text-xs"><thead><tr class="border-b text-slate-500"><th class="py-2">Store</th><th>From Time</th><th>To Time</th><th>Actions</th></tr></thead><tbody>${previewMappings.map((m,i)=>`<tr class="border-b border-slate-100"><td class="py-2">${esc(m.name)}</td><td>${esc(m.from)}</td><td>${esc(m.to)}</td><td><button type="button" class="mr-2 text-teal-700" data-preview-edit="${i}">Edit</button><button type="button" class="text-rose-700" data-preview-remove="${i}">Remove</button></td></tr>`).join('')}</tbody></table></div>`:'';};
  box.addEventListener('click',event=>{const target=event.target.closest('button');if(!target)return;
    if(target.hasAttribute('data-preview-add')) {if(!select.value||!from.value||!to.value){error.textContent='Choose a store and enter both times.';return;}if(previewMappings.some(m=>m.id===select.value&&m.from===from.value&&m.to===to.value)){error.textContent='This mapping is already listed.';return;}const store=prototypeStores.find(item=>item.id===select.value);previewMappings.push({id:store.id,name:store.name,from:from.value,to:to.value});select.value='';from.value='';to.value='';error.textContent='';draw();}
    if(target.hasAttribute('data-preview-edit')) {const m=previewMappings.splice(Number(target.dataset.previewEdit),1)[0];select.value=m.id;from.value=m.from;to.value=m.to;draw();}
    if(target.hasAttribute('data-preview-remove')) {previewMappings.splice(Number(target.dataset.previewRemove),1);draw();}
  });draw();
}
for(const item of [...ADM_ITEMS,...ADM_CATS.flatMap(category=>category.items)]) {
  if(delegated.has(item.l)) item.meta=()=>item.l==='Store Master'?'Catalog pending':'Delegated';
  if(item.l===serviceMaster) item.meta=()=> 'Service catalogue';
  if(item.l===groupMaster) item.meta=()=>'Billing, service and drug groups';
  if(item.l==='Audit Log') item.meta=()=>'Recorded changes';
  if(item.l==='Follow-up Duration Config') item.meta=()=>'Facility setting';
  if(['SOAP Master','Visit Type Master','OPD Scheduling Master','Role Master','Employee Role Mapping'].includes(item.l)) item.meta=()=>'Facility configuration';
  if(item.l==='Super Admin & Licensing') item.meta=()=>'Company access only';
}
DB=seedDB();
// Only the shell's synthetic profile is used for rendering the signed-in label.
for(const key of ['patients','visits','opVisits','serviceCenters','departments','stores','audit','services','soap',
  'employees','roles','empRoles','consultTariff','visitTypes']) {
  if(!['employees','roles','empRoles'].includes(key)) DB[key]=[];
}
DB.settings={followUpDays:14};
DB.schedules={};
S.adm.recent=[];
const supported=new Set(['quickReg','toggleSidebar','openSwitchUser','mAdd','mEdit','mSave','mToggle','closeModal','set','admHome',
  'mCodeUse','mRadio','noop','vtAdd','vtEdit','vtToggle','vtSave','fuSave','b1RoleNew','b1RolePick','b1RolePermission',
  'b1RoleSave','b1RoleAssign','b1SettingsSave','b1AuditNext','b1SoapAdd','b1SoapEdit','b1SoapSave',
  'b1ScheduleLoad','b1ScheduleSave','b1ScheduleDay']);
const groupActions=new Set(['gmType','gmNew','gmEdit','gmSave','gmGoLedgers',
  'gmFType','gmPickOpen','gmPickClose','gmPickSel']);
const bindAllowed=path=>typeof path==='string' && (
  path.startsWith('S.form.') || path.startsWith('S.b1.') || path.startsWith('S.adm.mf.') ||
  (groupOpen() && ['S.adm.gm.q','S.gmPick.q'].includes(path)) ||
  ['S.adm.q','S.adm.findQ','S.adm.fu','S.adm.rbacTab'].includes(path)
);

function decorate() {
  const root=document.querySelector('#app');
  const company=root.querySelector('aside [data-to=superadmin]');
  company?.setAttribute('aria-disabled','true');
  company?.setAttribute('title','Requires a separate company operator sign-in');
  const sheet=document.querySelector('#modal [data-act=noop]');
  if(sheet && S.modal) {
    sheet.setAttribute('role','dialog');
    const title=S.modal.type==='bulkTariffDemo'?'Bulk tariff revision':S.modal.type==='gmForm'?(S.form.id?'Modify Group':'New Group'):
      (config()?(S.modal.editId?'Edit ':'Add ')+config().noun:'Administration');
    sheet.setAttribute('aria-label',sheet.querySelector('h2')?.textContent??title);
  }
  for(const tile of root.querySelectorAll('[data-adm-tile]')) {
    const name=tile.dataset.admTile;
    if(!canView(name==='Role Master'||name==='Employee Role Mapping'?'Role Master & Employee Role Map':name)) {
      tile.setAttribute('aria-disabled','true');
      tile.setAttribute('title',delegated.has(name)?'Delegated or pending':'Unavailable for this staff role');
    }
  }
  if(S.adm.tab===serviceMaster) root.querySelector('main')?.classList.add('service-master-page');
  root.querySelector('#gsearch')?.setAttribute('readonly','');
  root.querySelector('[data-bind="S.b1.auditSearch"]')?.setAttribute('aria-label','Search user, module or event');
  if(groupOpen()) {
    for(const [id,label] of [['gm-q','Search code, name, path or ledger'],['gm-code','Group Code'],
      ['gm-name','Group Name'],['gm-parent','Parent Group']]) root.querySelector('#'+id)?.setAttribute('aria-label',label);
  }
  if(!config()) return;
  root.querySelector('[data-bind="S.adm.q"]')?.setAttribute('aria-label','Search '+config().noun+'s');
  if(S.modal?.type==='master') {
    for(const field of config().fields()) {
      root.querySelector('[data-bind="S.form.'+field[0]+'"]')?.setAttribute('aria-label',field[1]);
    }
    const picker=root.querySelector('[data-tagbox], [aria-label="Associated stores"]');
    if(picker && config()===department) departmentStorePreview(picker);
    else if(picker) {
      picker.setAttribute('aria-disabled','true');
      picker.setAttribute('title','Store catalog and mapping decisions are pending');
      for(const control of picker.querySelectorAll('input,button')) control.disabled=true;
      sheet.querySelectorAll('[data-act="mMultiAll"]').forEach(control=>{control.disabled=true;});
    }
  }
  for(const button of root.querySelectorAll('[data-act="mToggle"]')) {
    const row=DB[config().coll].find(item=>item.id===button.dataset.id);
    if(!row) continue;
    button.setAttribute('role','switch');
    button.setAttribute('aria-label',row.name+' active');
    button.setAttribute('aria-checked',String(row.active));
  }
}

render=()=>{
  if(!staff) return;
  originalRender();
  decorate();
  if(S.adm.tab===serviceMaster && serviceCatalogue.isNested()) {
    document.querySelector('button[data-act="admHome"][aria-label]')?.setAttribute('aria-label','Back to Services & Tariff Master');
  }
};
admFeatureBody=tab=>[serviceMaster,tariffGroupMaster].includes(tab)?serviceCatalogue.view():tab===groupMaster?groupMasterView.view():views.render(tab)??originalFeatureBody(tab);

function stop(event) {event.preventDefault();event.stopImmediatePropagation();}
document.addEventListener('click',event=>{
  const button=event.target.closest('[data-act]');
  if(!button) return;
  const {act,path,val,to,after}=button.dataset;
  if(act==='set' && path==='S.adm.tab'){
    stop(event);
    if(val==='Role Master & Employee Role Map') S.adm.rbacTab=after==='admErmTab'?'Employee Role Mapping':'Role Master';
    void openFeature(val);
    return;
  }
  if(act==='admHome' && S.adm.tab===serviceMaster && serviceCatalogue.back()) {stop(event);return;}
  if(act==='go') {stop(event);go(to);return;}
  if(groupActions.has(act)&&groupOpen()) {
    if(['gmNew','gmEdit','gmSave'].includes(act) && !staff.permissions.includes('admin.groups.write')) {
      stop(event);
      batchAccessDenied();
    }
    return;
  }
  if(!staff || !supported.has(act) || (act==='set' && !bindAllowed(path))){
    stop(event);
    if(staff) blocked();
  }
},true);
for(const eventName of ['input','change']) {
  document.addEventListener(eventName,event=>{
    const path=event.target.dataset.bind;
    if(path && !bindAllowed(path)) stop(event);
  },true);
}
document.addEventListener('input',event=>{
  if(event.target.dataset.bind!=='S.adm.q' || !masters[S.adm.tab]) return;
  clearTimeout(searchTimer);
  const tab=S.adm.tab;
  searchTimer=setTimeout(async()=>{
    if(S.adm.tab!==tab || pending) return;
    try { await loadMasters(); if(S.adm.tab===tab) render(); }
    catch(error) {toast('Could not refresh list',esc(error.message),'warn');}
  },200);
},true);
window.addEventListener('keydown',event=>{
  if(event.key==='Enter' && event.target.dataset.bind==='S.adm.findQ') {
    stop(event);
    const query=String(S.adm.findQ??'').trim().toLowerCase();
    const item=ADM_ITEMS.find(it=>query && it.l.toLowerCase().includes(query) && canView(admVal(it)));
    if(item) {
      S.adm.findQ='';
      if(item.after==='admErmTab') S.adm.rbacTab='Employee Role Mapping';
      else if(item.after==='admRoleTab') S.adm.rbacTab='Role Master';
      void openFeature(admVal(item));
    }
  }
},true);

async function allRows(path) {
  let cursor='';
  const items=[];
  let last;
  do {
    last=await api(path+(cursor?'?'+new URLSearchParams({after:cursor}):''));
    items.push(...last.items);
    cursor=last.next;
  } while(cursor);
  return {...last,items};
}
async function loadMasters() {
  const centers=staff.permissions.includes('admin.service-centers.view');
  const departments=staff.permissions.includes('admin.departments.view');
  const [a,b]=await Promise.all([
    centers?allRows(masters[centerMaster].path):null,
    departments?allRows(masters[departmentMaster].path):null,
  ]);
  DB.serviceCenters=a?.items??b?.centers??[];
  DB.departments=b?.items??[];
}
async function loadGroups() {
  groupMasterView.load(await api(groupPath));
}

async function openFeature(tab) {
  if(tab && !canView(tab)) {
    if(delegated.has(tab)) blocked(); else batchAccessDenied();
    return;
  }
  if(pending) return;
  const token=Symbol();
  refreshToken=token;
  pending=true;
  try {
    if(!adminLoaded || masters[tab]) await loadMasters();
    if(tab===serviceMaster) await serviceCatalogue.open();
    else if(tab===tariffGroupMaster) await serviceCatalogue.openGroups();
    else if(tab===groupMaster) await loadGroups();
    else if(tab && !masters[tab]) await views.load(tab);
    if(token!==refreshToken) return;
    adminLoaded=true;
    S.adm.tab=tab;
    S.adm.q='';
    S.modal=null;
    S.gmPick.open=false;
    const url=new URL(location.href);
    if(tab) url.searchParams.set('master',masters[tab]?.slug??tab);
    else url.searchParams.delete('master');
    history.replaceState(null,'',url);
    render();
  } catch(error) {toast('Could not open Administration',esc(error.message),'warn');}
  finally {pending=false;}
}
async function mutate(path,body,reload,message) {
  if(pending) return;
  pending=true;
  let saved=false;
  try {
    await api(path,{body});
    saved=true;
    S.modal=null;
    await reload();
    render();
    toast(message,'');
  } catch(error) {
    if(saved) {
      render();
      toast('Saved. Refresh to load the changes.',esc(error.message),'warn');
    } else if(S.modal?.type==='master') {
      const name=error.code==='DUPLICATE_NAME'?'name':error.code==='DEPARTMENT_CENTER_UNAVAILABLE'?'scId':'code';
      S.formErr={[name]:esc(error.message)};
      render();
    } else toast('Change not saved',esc(error.message),'warn');
  } finally {pending=false;}
}
ACT.admHome=()=>void openFeature(null);
ACT.mAdd=()=>{previewMappings=[];return canWrite()?originalAdd():batchAccessDenied();};
ACT.mEdit=data=>{previewMappings=[];return canWrite()?originalEdit(data):batchAccessDenied();};
ACT.mToggle=({id})=>{
  if(!canWrite()) return batchAccessDenied();
  const row=DB[config().coll].find(item=>item.id===id);
  if(!row) return;
  void mutate(masters[S.adm.tab].path+'/'+id+'/status',
    {revision:row.revision,active:!row.active},loadMasters,config().noun+' status saved');
};
ACT.mSave=()=>{
  if(!canWrite()) return batchAccessDenied();
  const {code,name,type,location,active,revision,scId,hod}=S.form;
  const M=config(),id=S.modal.editId;
  const previous=DB[M.coll].find(row=>row.id===id);
  const errors={};
  if(!code.trim()) errors.code='Required';
  else if(code.trim().toUpperCase()!==previous?.code && (!CODE_RE.test(code.trim().toUpperCase()) || code.trim().length<3 || code.trim().length>16)) errors.code='Use 3–16 letters, numbers or hyphens';
  if(!name.trim()) errors.name='Required';
  if(M!==department && !type) errors.type='Required';
  if(M===department && (previewMappings.length || document.querySelector('[aria-label="Preview store"]')?.value || document.querySelector('[aria-label="Preview From Time"]')?.value || document.querySelector('[aria-label="Preview To Time"]')?.value)) { toast('Preview mappings cannot be saved','Remove preview mappings before saving. Store Master integration is pending.','warn'); return; }
  if(M===department && !scId) errors.scId='Required';
  if(Object.keys(errors).length) {
    S.formErr=errors;
    render();
    return;
  }
  const fields=M===department?{code,name,scId,hod,active}:{code,name,type,location,active};
  const path=masters[S.adm.tab].path;
  void mutate(id?path+'/'+id+'/edit':path,id?{...fields,revision}:fields,loadMasters,config().noun+' saved');
};
ACT.quickReg=()=>go('op');
ACT.openSwitchUser=async()=>{
  try {
    await api('/auth/sign-out',{method:'POST'});
    staffChannel.postMessage('changed');
    location.replace('/?signin=1#admin');
  }
  catch(error){toast('Could not sign out',esc(error.message),'warn');}
};
window.addEventListener('his-session-invalid',()=>location.replace('/?signin=1#admin'));
staffChannel.onmessage=event=>{
  if(event.data==='changed') location.replace('/?signin=1#admin');
};

S.b1={};
const serviceCatalogue=installServiceCatalogue({api,esc,ic,btn,modalWrap,modalHead,openModal,rerender:()=>render(),mutate,MODALS,
  canWrite:()=>staff?.permissions.includes('admin.services.write'),isOpen:()=>[serviceMaster,tariffGroupMaster].includes(S.adm.tab)});
const views=installAdministrationViews({ACT,MODALS,DB,S,api,mutate,esc,card,cardHead,field,input,btn,select,table,td,searchBox,badge,timeZone:()=>staff.timeZone,
  modalWrap,modalHead,modalFoot,openModal,setPath,render:()=>render(),toast});
const finishStartup=beginAuroraLoading(document.getElementById('app'));
try {
  staff=await api('/me');
  const eligible=Object.keys(masters).some(canView)||[serviceMaster,groupMaster,...configuration,'Audit Log','Role Master & Employee Role Map'].some(canView);
  if(!eligible) location.replace('/?overview=1#admin');
  else {
    setApiStaff(staff);
    const profile=curUser();
    profile.ename=staff.displayName;
    profile.name=staff.displayName;
    for(const role of userRoles()) role.name='Hospital staff';
    S.route='admin';
    const slug=new URL(location.href).searchParams.get('master');
    const tab=Object.keys(masters).find(name=>masters[name].slug===slug)??slug;
    await openFeature(canView(tab)?tab:null);
  }
} catch(error) {
  if(error.status===401) location.replace('/?signin=1#admin');
  else document.getElementById('boot').textContent='Administration could not load. Refresh to retry.';
} finally {finishStartup();}
