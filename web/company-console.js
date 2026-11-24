import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-500.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/inter/latin-700.css';
import './company.css';
import { createIcons, icons } from 'lucide';
import { api } from '../http.js';

const root=document.querySelector('#app');
const overlay=document.querySelector('#company-overlay');
const S={route:'licensing',q:'',status:'All',operator:null,rows:[],events:[],modal:null,error:'',busy:false,collapsed:false};
const NAV=[{id:'licensing',label:'Super Admin',sub:'Company Super Admin',icon:'key-square'}];
const canRoute=()=>true;
const navBadge=()=>0;
const curUser=()=>S.operator;
const userRoles=()=>[{name:'Company operator'}];
const can=(_mod,name)=>name!=='Payments & Subscriptions';
const avatar=name=>`<span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-teal-100 text-[11px] font-bold text-teal-800">${esc(initials(name))}</span>`;
const T0=new Date();
const dateFormat=new Intl.DateTimeFormat('en-IN',{day:'2-digit',month:'short',year:'numeric'});
const fmt=date=>dateFormat.format(new Date(date));
const pending='Pending · outside onboarding scope';
const statusLabels={queued:'Queued',provisioning:'Provisioning',ready:'Ready for activation',activating:'Activating',active:'Active',failed:'Failed'};
const statusTone={active:'emerald',ready:'teal',failed:'rose',provisioning:'amber',activating:'amber',queued:'slate'};
const attention=()=>[{n:S.rows.filter(row=>row.status==='failed').length}];

function kpis() {
  const cards=[
    ['building-2','Total active clients',S.rows.filter(row=>row.status==='active').length,'of '+S.rows.length+' registered'],
    ['git-branch','Provisioned hospitals',S.rows.filter(row=>['ready','activating','active'].includes(row.status)).length,'Database and permission checks passed'],
    ['bed-double','Total licensed beds','—',pending],
    ['indian-rupee','Monthly recurring revenue','—',pending],
  ];
  return `<div class="grid grid-cols-2 gap-3 xl:grid-cols-[repeat(3,minmax(0,1fr))_minmax(0,1.55fr)]">${cards.map(([icon,label,value,sub])=>
    `<div class="flex items-start gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3.5"><div class="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-teal-50 text-brand">${ic(icon,'w-5 h-5')}</div>
    <div class="min-w-0"><div class="text-[11px] font-semibold uppercase tracking-wider text-slate-500">${label}</div><div class="text-[24px] font-bold tracking-tight text-ink">${value}</div><div class="text-[11.5px] text-slate-500">${sub}</div></div></div>`).join('')}</div>`;
}
function rowAction(row) {
  if(row.pendingAction) return badge(row.pendingAction==='retry'?'Retry queued':'Activation queued','amber');
  const attrs=`data-id="${esc(row.id)}"`;
  if(row.status==='failed') return btn('Retry provisioning',{act:'retry',attrs,size:'sm',icon:'rotate-ccw'});
  if(row.status==='ready') return btn('Activate hospital',{act:'activate',attrs,size:'sm',icon:'power'});
  return '';
}
function clientsScreen() {
  const term=S.q.trim().toLowerCase();
  const rows=S.rows.filter(row=>[row.name,row.siteName,row.code,row.location,row.contactName,row.phone].join(' ').toLowerCase().includes(term) &&
    (S.status==='All' || (S.status==='Active'?row.status==='active':row.status!=='active')));
  const failures=attention()[0].n;
  return `<div class="flex h-full flex-col">${kpis()}
    ${failures?`<div class="mt-3 flex flex-wrap items-center gap-2 text-[12px] font-semibold text-slate-600">${ic('siren','w-4 h-4 text-rose-500')}Needs attention ${badge(failures+' failed','rose')}</div>`:''}
    <section class="mt-3 flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div class="flex items-center gap-2 border-b border-slate-100 px-3 pb-2 pt-2.5"><span class="h-5 w-1 rounded-full bg-brand"></span>
        <h2 class="text-[14px] font-bold text-ink">Clients &amp; branches</h2><span class="text-[12px] text-slate-500">${rows.length} of ${S.rows.length} clients</span>
        <div class="ml-auto flex items-center gap-1.5">${btn('Export CSV',{size:'sm',icon:'download',disabled:true,attrs:'title="'+pending+'"'})}
          ${btn('Add Client / Branch',{v:'primary',size:'sm',icon:'plus',act:'newClient'})}</div></div>
      <div class="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-50/50 px-3 py-2">
        <label class="flex h-9 w-[320px] items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 focus-within:border-teal-600 focus-within:ring-2 focus-within:ring-teal-600/15">
        ${ic('search','w-4 h-4 text-slate-400')}<input id="q-main" aria-label="Search clients" value="${esc(S.q)}" placeholder="Search client, branch, code, contact or phone" class="w-full bg-transparent text-[13px] outline-none"></label>
        ${seg('status',S.status,[['All','All status'],'Active','Inactive'])}
        ${term || S.status!=='All'?btn('Clear filters',{act:'clearFilters',size:'sm',v:'ghost',icon:'filter-x'}):''}</div>
      <div class="min-h-0 flex-1 overflow-auto"><table class="w-full min-w-[840px]">
        <thead class="sticky top-0 bg-slate-50"><tr class="text-left text-[10.5px] font-bold uppercase tracking-wider text-slate-500">
        ${['Client / branch & location','Contact · phone','Onboarded','Status','Actions'].map(label=>`<th scope="col" class="px-3 py-2">${label}</th>`).join('')}</tr></thead>
        <tbody>${rows.map(row=>`<tr class="border-t border-slate-200 bg-white hover:bg-slate-50/60">
          <td class="px-3 py-2.5"><div class="flex items-center gap-2.5"><span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-teal-700 text-[11px] font-bold text-white">${esc(initials(row.name))}</span>
          <div><div class="text-[13.5px] font-bold text-ink">${esc(row.name)}</div><div class="text-[11px] text-slate-500"><span class="font-mono">${esc(row.code)}</span> · ${esc(row.siteName)} · ${esc(row.location)}</div></div></div></td>
          <td class="px-3 py-2.5 text-[12px]"><div>${esc(row.contactName)}</div><div class="font-mono text-slate-500">+91 ${esc(row.phone)}</div></td>
          <td class="px-3 py-2.5 text-[12px] text-slate-500">${fmt(row.createdAt)}</td>
          <td class="px-3 py-2.5">${badge(statusLabels[row.status]??'Unknown',statusTone[row.status])}
            ${row.failure?`<div class="mt-1 text-[11px] text-rose-700">${esc(row.failure)}</div>`:''}</td><td class="px-3 py-2.5">${rowAction(row)}</td></tr>`).join('')
          || '<tr><td colspan="5" class="py-14 text-center text-[13px] text-slate-500">No clients match.</td></tr>'}</tbody>
      </table></div><div class="border-t border-slate-100 bg-slate-50/60 px-3 py-2 text-[11.5px] text-slate-500">Hospital sign-in requires activation.</div>
    </section></div>`;
}
function activityScreen() {
  return `<section class="overflow-auto rounded-xl border border-slate-200 bg-white">
    <h2 class="px-4 py-3 text-[14px] font-bold text-ink">Activity Log</h2>
    <table class="w-full text-left text-[12.5px]"><thead class="bg-slate-50"><tr>${['Time','User','Client','Event'].map(label=>`<th scope="col" class="px-4 py-2">${label}</th>`).join('')}</tr></thead>
    <tbody>${S.events.map(row=>`<tr class="border-t border-slate-100">${[new Date(row.occurredAt).toLocaleString('en-IN'),row.operator,row.hospital,row.action].map(value=>`<td class="px-4 py-2">${esc(value)}</td>`).join('')}</tr>`).join('') || '<tr><td colspan="4" class="px-4 py-6">No onboarding events yet.</td></tr>'}</tbody></table></section>`;
}
function formDrawer() {
  const entry=(label,name,options={})=>field(label,`<input name="${name}" type="${options.type??'text'}" class="${INPUT} border-slate-200" ${options.attributes??''} ${options.optional?'':'required'}>`,{req:!options.optional,cls:options.cls??''});
  const section=(n,title,sub,icon,fields)=>`<section>${secTitle(n,title,sub,icon)}<div class="grid grid-cols-2 gap-3">${fields}</div></section>`;
  return drawerWrap(`<form id="onboard-form" class="flex h-full min-h-0 flex-col">
    ${mHead('Add new client','Provision a hospital with its initial site and staff accounts','plus')}
    <div class="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
      <div class="grid grid-cols-2 gap-2"><div class="rounded-xl border border-teal-600 bg-teal-50/60 px-3 py-2.5 text-[13px] font-semibold text-ink">New client</div>
      <div class="rounded-xl border border-slate-200 px-3 py-2.5 text-[12px] text-slate-500">Branch for existing client · Pending</div></div>
      ${section(1,'Client details','hospital / group','building-2',
        entry('Client / hospital name','name',{cls:'col-span-2',attributes:'maxlength="100"'})+
        field('Corporate address',`<textarea name="address" class="${INPUT} h-auto resize-none border-slate-200 py-2" rows="2" maxlength="240" required></textarea>`,{req:true,cls:'col-span-2'}))}
      ${section(2,'Branch details','initial site only','git-branch',
        entry('Branch name','siteName',{attributes:'maxlength="100"'})+
        entry('Branch code','code',{attributes:'maxlength="24" pattern="[A-Za-z0-9][A-Za-z0-9\\-]{2,23}"'})+
        entry('Location','location',{cls:'col-span-2',attributes:'maxlength="100"'}))}
      ${section(3,'Contact information','initial administrator','contact-round',
        entry('Primary contact person','contactName',{attributes:'maxlength="90"'})+
        entry('Designation','contactRole',{optional:true,attributes:'maxlength="90"'})+
        entry('Phone number','phone',{attributes:'maxlength="10" inputmode="numeric" pattern="[0-9]{10}" placeholder="+91 · 10 digits"'})+
        entry('Email','adminLogin',{type:'email',attributes:'placeholder="admin@hospital.test" maxlength="120"'})+
        entry('Administrator password','adminPassword',{type:'password',cls:'col-span-2',attributes:'autocomplete="new-password" minlength="12" maxlength="128"'}))}
      ${section(4,'OP Reception','initial synthetic account','users',
        entry('Reception email','receptionLogin',{type:'email',attributes:'placeholder="reception@hospital.test" maxlength="120"'})+
        entry('Reception password','receptionPassword',{type:'password',attributes:'autocomplete="new-password" minlength="12" maxlength="128"'}))}
      <section>${secTitle(5,'Initial status','','power')}<div class="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-[13px] font-semibold text-slate-700">Inactive · activate after database validation</div></section>
      <p id="company-form-error" role="alert" class="text-[13px] font-medium text-rose-700"></p>
    </div>
    ${mFoot('Synthetic .test accounts only',btn('Cancel',{act:'close',attrs:'type="button"'})+btn('Create client & branch',{v:'primary',icon:'check',attrs:'type="submit"'}))}
    </form>`,700);
}
function actionDialog() {
  const activating=S.modal.action==='activate';
  return modalWrap(`${mHead(activating?'Activate hospital':'Retry provisioning',esc(S.modal.row.name),activating?'power':'rotate-ccw')}
    <p class="px-5 py-4 text-[13px] text-slate-600">${activating?'The worker rechecks database identity, migrations and permissions before allowing staff sign-in.':'Retry uses the existing request and resumes the same database when it can be verified.'}</p>
    <p id="company-form-error" role="alert" class="px-5 text-[13px] text-rose-700"></p>
    ${mFoot('Recorded in Activity Log',btn('Cancel',{act:'close'})+btn(activating?'Confirm activation':'Confirm retry',{v:'primary',act:'confirm'}))}`);
}
function signInView() {
  return `<main class="grid min-h-dvh place-items-center px-5"><form id="company-sign-in" class="w-full max-w-sm space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
    <div class="flex items-center gap-2.5">${LOGO_MARK}<span class="text-[15px] font-bold">LIFE HIS <span class="text-brand">Flash</span></span></div>
    <h1 class="text-[20px] font-semibold">Company Super Admin</h1>
    ${field('Company email',`<input class="${INPUT} border-slate-200" name="login" type="email" autocomplete="username" required>`)}
    ${field('Password',`<input class="${INPUT} border-slate-200" name="password" type="password" autocomplete="current-password" required>`)}
    ${S.error?`<p role="alert" class="text-[13px] text-rose-700">${esc(S.error)}</p>`:''}
    ${btn('Sign in',{v:'primary',attrs:'type="submit"'})}</form></main>`;
}
function render() {
  const focused=document.activeElement, restoreSearch=focused?.id==='q-main';
  const at=restoreSearch?focused.selectionStart:null;
  root.innerHTML=S.operator?`<div class="flex h-dvh overflow-hidden">${sidebar()}<div class="flex min-w-0 flex-1 flex-col">
    <header class="flex h-14 shrink-0 items-center gap-2 border-b border-slate-200 bg-white px-6 text-[13px]"><span class="text-slate-400">LIFE HIS Flash</span>${ic('chevron-right','w-3.5 h-3.5 text-slate-300')}<strong>Super Admin</strong></header>
    <main class="flex-1 overflow-auto px-5 py-4 sm:px-6">${S.error?`<p role="alert" class="mb-3 text-sm text-rose-700">${esc(S.error)}</p>`:''}${screen()}</main></div></div>`:signInView();
  if(restoreSearch) {const search=root.querySelector('#q-main');search?.focus();if(at!==null) search?.setSelectionRange(at,at);}
  createIcons({icons,attrs:{'stroke-width':1.9}});
}
let modalFocus,refreshing;
function openModal(modal) {
  modalFocus=document.activeElement;
  S.modal=modal;
  overlay.innerHTML=modal.action==='newClient'?formDrawer():actionDialog();
  root.inert=true;
  const dialog=overlay.querySelector('[role="dialog"]');
  const heading=dialog.querySelector('h3');
  heading.id='company-dialog-title';
  dialog.setAttribute('aria-labelledby',heading.id);
  createIcons({icons,attrs:{'stroke-width':1.9}});
  (dialog.querySelector('input')??dialog.querySelector('button'))?.focus();
}
function closeModal() {
  S.modal=null;
  overlay.replaceChildren();
  root.inert=false;
  if(modalFocus?.isConnected) modalFocus.focus();
}
async function refresh() {
  const operator=S.operator;
  if(!operator || S.modal || refreshing) return;
  refreshing=true;
  try {
    const rows=await api('/superadmin/customers');
    const events=S.route==='activity'?await api('/superadmin/activity'):S.events;
    if(S.operator!==operator) return;
    if(JSON.stringify(rows)!==JSON.stringify(S.rows)||JSON.stringify(events)!==JSON.stringify(S.events)||S.error) {
      Object.assign(S,{rows,events,error:''});
      if(!S.modal) render();
    }
  } catch(error) {
    if(S.operator!==operator) return;
    if(error.status===401) {S.operator=null;S.rows=[];S.events=[];closeModal();}
    S.error=error.message;
    render();
  } finally {refreshing=false;}
}
async function mutate(path,body,form) {
  if(S.busy) return;
  S.busy=true;
  const controls=overlay.querySelectorAll('button');
  for(const control of controls) control.disabled=true;
  try {
    await api(path,{method:'POST',body});
    closeModal();
    await refresh();
  } catch(error) {
    if(error.status===401) {closeModal();S.operator=null;S.error=error.message;render();}
    else {
      const message=overlay.querySelector('#company-form-error');
      if(message) message.textContent=error.message;
      form?.querySelector('input[type="password"]')?.focus();
    }
  } finally {
    S.busy=false;
    for(const control of controls) control.disabled=false;
  }
}
document.addEventListener('submit',async event=>{
  event.preventDefault();
  const form=event.target;
  const body=Object.fromEntries(new FormData(form));
  if(form.id==='onboard-form') return mutate('/superadmin/customers',body,form);
  if(form.id!=='company-sign-in'||S.busy) return;
  S.busy=true;
  try {
    S.operator=await api('/superadmin/auth/sign-in',{body});
    S.error='';
    render();
    await refresh();
  } catch(error) {S.error=error.message;render();}
  finally {S.busy=false;}
});
document.addEventListener('click',async event=>{
  const shellAction=event.target.closest('[data-act]')?.dataset.act;
  if(shellAction==='go') {S.route='licensing';render();return;}
  if(shellAction==='toggleSidebar') {S.collapsed=!S.collapsed;render();return;}
  if(shellAction==='openSwitchUser') {
    try {await api('/superadmin/auth/sign-out',{method:'POST'});S.operator=null;S.rows=[];S.events=[];}
    catch(error) {S.error=error.message;}
    render();return;
  }
  const button=event.target.closest('[data-sa]');
  if(!button) return;
  const {sa:action,id,r}=button.dataset;
  if(action==='nav') {
    S.route=r;
    render();
    await refresh();
  } else if(action==='newClient') openModal({action});
  else if(action==='activate'||action==='retry') {
    const row=S.rows.find(item=>item.id===id);
    if(row) openModal({action,row});
  } else if(action==='confirm' && S.modal) {
    await mutate('/superadmin/customers/'+S.modal.row.id+'/'+S.modal.action);
  } else if(!S.busy && (action==='close'||(action==='backdrop'&&event.target===button))) closeModal();
  else if(action==='set'&&button.dataset.path==='status') {S.status=button.dataset.val;render();}
  else if(action==='clearFilters') {S.q='';S.status='All';render();}
});
root.addEventListener('input',event=>{
  if(event.target.id==='q-main') {S.q=event.target.value;render();}
});
document.addEventListener('keydown',event=>{
  if(S.modal && event.key==='Escape' && !S.busy) closeModal();
  if(!S.modal && event.key==='/' && !event.target.matches('input,textarea')) {
    const search=root.querySelector('#q-main');
    if(search) {event.preventDefault();search.focus();}
  }
});
try {S.operator=await api('/superadmin/me');}
catch(error) {if(error.status!==401) S.error=error.message;}
render();
await refresh();
setInterval(()=>void refresh(),1200);
