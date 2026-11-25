import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-500.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/inter/latin-700.css';
import './company.css';
import { createIcons, icons } from 'lucide';
import { api } from '../http.js';

const root=document.querySelector('#app');
const overlay=document.querySelector('#company-overlay');
const S={route:'licensing',q:'',status:'All',operator:null,rows:[],loaded:false,activity:null,activityCustomer:'',before:null,detail:null,recent:null,modal:null,error:'',notice:'',busy:false,collapsed:matchMedia('(max-width: 800px)').matches};
const NAV=[{id:'licensing',label:'Super Admin',sub:'Company Super Admin',icon:'key-square'}];
const canRoute=()=>true;
const navBadge=()=>0;
const curUser=()=>S.operator;
const userRoles=()=>[{name:'Company operator'}];
const avatar=name=>`<span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-teal-100 text-[11px] font-bold text-teal-800">${esc(initials(name))}</span>`;
const dateFormat=new Intl.DateTimeFormat('en-IN',{day:'2-digit',month:'short',year:'numeric'});
const fmt=date=>dateFormat.format(new Date(date));
const statusLabels={queued:'Queued',provisioning:'Provisioning',ready:'Ready for activation',activating:'Activating',active:'Active',failed:'Failed'};
const statusTone={active:'emerald',ready:'teal',failed:'rose',provisioning:'amber',activating:'amber',queued:'slate'};
const metrics=[
  ['active','Active hospitals','building-2','Staff sign-in enabled','bg-emerald-50 text-emerald-700'],
  ['ready','Ready to activate','power','Waiting for confirmation','bg-teal-50 text-teal-700'],
  ['progress','In progress','loader-circle','Queued or running','bg-amber-50 text-amber-700'],
  ['failed','Needs attention','triangle-alert','Recorded failures','bg-rose-50 text-rose-700'],
];
const group=row=>row.pendingAction || ['queued','provisioning','activating'].includes(row.status)?'progress':row.status;
const statusText=row=>row.pendingAction?(row.pendingAction==='retry'?'Retry queued':'Activation queued'):statusLabels[row.status];
const statusBadge=row=>badge(statusText(row),row.pendingAction?'amber':statusTone[row.status]);
const selectedRow=()=>S.rows.find(row=>row.id===S.modal?.id);
const when=date=>new Date(date).toLocaleString('en-IN',{dateStyle:'medium',timeStyle:'short'});
const dataId=row=>'data-id="'+esc(row.id)+'"';
const counts=()=>S.rows.reduce((total,row)=>(total[group(row)]++,total),{active:0,ready:0,progress:0,failed:0});

function kpis(total) {
  return `<div aria-label="Hospital status counts" class="grid grid-cols-2 gap-2.5 xl:grid-cols-4">${metrics.map(([key,label,icon,description,tone])=>
    `<button type="button" data-sa="filter" data-key="${key}" aria-pressed="${S.status===key}" class="flex min-w-0 items-start gap-2.5 rounded-xl border bg-white p-3 text-left hover:border-teal-500 focus-visible:outline-2 focus-visible:outline-teal-700 ${S.status===key?'border-teal-600 ring-1 ring-teal-600':'border-slate-200'}">
       <span class="hidden h-9 w-9 shrink-0 items-center justify-center rounded-lg sm:flex ${tone}">${ic(icon,'h-4 w-4')}</span>
       <span class="min-w-0"><span class="block text-[12px] font-semibold text-slate-700">${label}</span><span class="block text-2xl font-bold tabular-nums text-ink">${S.loaded?total[key]:'—'}</span>
       <span class="block text-[11px] text-slate-500">${description}</span></span></button>`).join('')}</div>`;
}

function attentionBar(total) {
  const links=[
    total.ready && btn(total.ready+' awaiting activation',{act:'filter',attrs:'data-key="ready"',icon:'power',size:'sm'}),
    total.failed && btn(total.failed+' failed · review',{act:'filter',attrs:'data-key="failed"',icon:'triangle-alert',size:'sm'}),
  ].filter(Boolean);
  return links.length?`<section aria-label="Action required" class="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2">
    <strong class="mr-1 text-[12px] text-amber-900">Action required</strong>${links.join('')}</section>`:'';
}

function rowAction(row) {
  const attrs=dataId(row);
  switch(group(row)) {
    case 'ready': return btn('Activate hospital',{act:'activate',attrs,disabled:!!S.error,size:'sm',icon:'power'});
    case 'failed': return btn('Review failure',{act:'detail',attrs,size:'sm',icon:'triangle-alert'});
    case 'progress': return btn('View progress',{act:'detail',attrs,size:'sm',icon:'chevron-right'});
    default: return btn('View details',{act:'detail',attrs,size:'sm',icon:'chevron-right'});
  }
}

function clientsScreen() {
  const term=S.q.trim().toLowerCase(),total=counts();
  const rows=S.rows.filter(row=>(S.status==='All'||group(row)===S.status) &&
    [row.name,row.siteName,row.code,row.location,row.contactName,row.phone].join(' ').toLowerCase().includes(term));
  const empty=S.loaded?(S.rows.length?'No hospitals match these filters.':'No hospitals have been requested yet.'):
    (S.error?'The hospital list is unavailable.':'Loading hospitals…');
  return `<div class="space-y-3">${kpis(total)}${attentionBar(total)}
    <section class="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div class="flex flex-wrap items-center gap-2 border-b border-slate-100 px-3 py-2.5">
        <span class="h-5 w-1 rounded-full bg-brand"></span><h2 class="text-[14px] font-bold text-ink">Hospitals</h2>
        ${S.loaded?`<span class="text-[12px] text-slate-500">${rows.length} of ${S.rows.length}${S.rows.length===250?' shown':''}</span>`:''}
        <div class="ml-auto">${btn('Onboard hospital',{v:'primary',size:'sm',icon:'plus',act:'newClient',disabled:!S.loaded||!!S.error})}</div>
      </div>
      <div class="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-50/50 px-3 py-2">
        <label class="flex h-9 w-full max-w-80 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 focus-within:ring-1 focus-within:ring-teal-600">
        ${ic('search','w-4 h-4 text-slate-500')}<input id="q-main" aria-label="Search hospitals" value="${esc(S.q)}" placeholder="Search hospital, site, code or contact" class="w-full bg-transparent text-[13px] outline-none"></label>
        <label class="flex items-center gap-2 text-[12px] font-medium text-slate-700">Status
          <select id="hospital-filter" aria-label="Status" class="h-9 rounded-lg border border-slate-300 bg-white px-2 text-[13px]">
          ${[['All','All hospitals'],...metrics.map(([key,label])=>[key,label])].map(([key,label])=>`<option value="${key}" ${S.status===key?'selected':''}>${label}</option>`).join('')}</select></label>
        ${term||S.status!=='All'?btn('Clear filters',{act:'clearFilters',size:'sm',v:'ghost'}):''}
      </div>
      <div data-list-scroll class="overflow-auto"><table class="w-full min-w-[770px]">
        <thead class="bg-slate-50"><tr class="text-left text-[10.5px] font-bold uppercase tracking-wider text-slate-600">
        ${['Hospital / initial facility','Contact','Requested','Onboarding status','Action'].map(label=>`<th scope="col" class="px-3 py-2">${label}</th>`).join('')}</tr></thead>
        <tbody>${rows.map(row=>`<tr class="border-t border-slate-100 bg-white hover:bg-teal-50/30">
          <td class="px-3 py-2.5"><div class="flex items-center gap-2.5"><span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-teal-700 text-[11px] font-bold text-white">${esc(initials(row.name))}</span>
          <div><button type="button" data-sa="detail" ${dataId(row)} class="text-left text-[13.5px] font-bold text-ink hover:text-teal-700 hover:underline">${esc(row.name)}</button>
          <div class="text-[11.5px] text-slate-600"><span class="font-mono">${esc(row.code)}</span> · ${esc(row.siteName)} · ${esc(row.location)}</div></div></div></td>
          <td class="px-3 py-2.5 text-[12px]"><div>${esc(row.contactName)}</div><div class="text-slate-600">+91 ${esc(row.phone)}</div></td>
          <td class="px-3 py-2.5 text-[12px] text-slate-600">${fmt(row.createdAt)}</td>
          <td class="px-3 py-2.5">${statusBadge(row)}<div class="mt-1 text-[11.5px] text-slate-600">Staff sign-in ${row.status==='active'?'enabled':'locked'}</div>
          ${row.failure && !row.pendingAction?`<div class="mt-1 max-w-48 text-[11.5px] text-rose-700">${esc(row.failure)}</div>`:''}</td>
          <td class="px-3 py-2.5">${rowAction(row)}</td></tr>`).join('')
          || `<tr><td colspan="5" class="px-3 py-9 text-center text-[13px] text-slate-600">${empty}</td></tr>`}</tbody>
      </table></div>
      ${S.rows.length===250?'<p class="border-t border-slate-100 px-3 py-2 text-[12px] text-slate-600">The counts and filters cover the 250 most recent requests.</p>':''}
    </section></div>`;
}

function activityTable(events,compact=false) {
  return `<div class="overflow-auto"><table class="w-full text-left text-[12px] ${compact?'min-w-[360px]':'min-w-[540px]'}">
      <thead class="bg-slate-50 text-slate-700"><tr>${['Time','Event','Requested by',...(compact?[]:['Hospital'])].map(label=>`<th scope="col" class="px-3 py-2">${label}</th>`).join('')}</tr></thead>
      <tbody>${events.map(row=>`<tr class="border-t border-slate-100"><td class="px-3 py-2 text-slate-600">${esc(when(row.occurredAt))}</td>
        <td class="px-3 py-2 font-semibold">${esc(row.action)}</td><td class="px-3 py-2">${esc(row.operator)}</td>
        ${compact?'':`<td class="px-3 py-2">${esc(row.hospital)}</td>`}</tr>`).join('')}</tbody>
    </table></div>`;
}

function activityScreen() {
  const page=S.activity;
  return `<section class="overflow-hidden rounded-xl border border-slate-200 bg-white">
    <div class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-3 py-2.5">
      <h2 class="text-[14px] font-bold text-ink">Activity Log</h2>
      <label class="flex max-w-full items-center gap-2 text-[12px] font-medium">Hospital
      <select id="activity-hospital" aria-label="Hospital" class="h-9 min-w-0 rounded-lg border border-slate-300 bg-white px-2 text-[13px]">
        <option value="">All hospitals</option>${S.rows.map(row=>`<option value="${esc(row.id)}" ${S.activityCustomer===row.id?'selected':''}>${esc(row.name)} · ${esc(row.code)}</option>`).join('')}</select></label>
    </div>
    ${page?.items.length?activityTable(page.items):`<p class="px-3 py-6 text-[13px] text-slate-600">${S.error?'Activity could not be refreshed.':page?'No events on this page.':'Loading activity…'}</p>`}
    ${page && (page.nextBefore||S.before)?`<div class="flex gap-2 border-t border-slate-100 px-3 py-2">
      ${S.before?btn('Latest events',{act:'latest',size:'sm'}):''}${page.nextBefore?btn('Older events',{act:'older',size:'sm',icon:'chevron-right',disabled:!!S.error}):''}</div>`:''}
  </section>`;
}

function detailAction(row) {
  if(S.error && ['ready','failed'].includes(group(row))) return '<p class="text-[12px] text-slate-600">Refresh the directory before taking action.</p>';
  switch(group(row)) {
    case 'ready': return btn('Activate hospital',{v:'primary',act:'activate',attrs:dataId(row),icon:'power'});
    case 'failed': return btn('Retry provisioning',{act:'retry',attrs:dataId(row),icon:'rotate-ccw'});
    case 'active': return `<a id="staff-sign-in-link" href="/#op" target="_blank" rel="noopener" class="inline-flex rounded-lg bg-teal-700 px-3 py-2 text-[13px] font-semibold text-white hover:bg-teal-800">Open staff sign-in ↗</a>`;
    default: return '<p class="text-[12px] text-slate-600">Work is queued or running. No further action is needed.</p>';
  }
}

function detailDrawer(row) {
  if(!row) return drawerWrap(mHead('Hospital details','Refreshing the directory','building-2'),620);
  const detail=S.detail?.id===row.id?S.detail:null;
  const validation=detail?.validation;
  const evidence=validation?({ 'Database validated':'Setup validation passed', 'Hospital activated':'Activation checks passed',
    'Activation failed':'Activation checks failed', 'Provisioning failed':'Setup or validation failed' }[validation.action]):'';
  const descriptions={
    ready:'Setup passed. Confirm activation to let hospital staff sign in.',
    active:'Activation is complete. Staff can sign in with their hospital accounts.',
    failed:'Staff access is locked. If a retry fails again, contact support with the hospital code and event time.',
    progress:'Staff access remains locked while setup or activation runs.',
  };
  const account=entry=>`<div class="break-all"><strong>${entry.kind==='admin'?'IT Admin':'OP Reception'}</strong> · ${esc(entry.login)}</div>`;
  return drawerWrap(`${mHead(esc(row.name),esc(row.code)+' · '+esc(row.siteName),'building-2')}
    <div data-drawer-scroll class="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
    ${S.error?'<p role="alert" class="rounded-lg bg-amber-50 p-3 text-[12px] text-amber-900">This view may be out of date. The directory could not be refreshed.</p>':''}
    <section class="rounded-xl border border-teal-200 bg-teal-50/50 p-3">
      <div role="status" class="flex flex-wrap items-center gap-2">${statusBadge(row)}${badge(row.status==='active'?'Staff sign-in enabled':'Staff sign-in locked',row.status==='active'?'emerald':'slate')}</div>
      <p class="mt-2 text-[13px] text-slate-700">${descriptions[group(row)]}</p>
      ${row.failure&&!row.pendingAction?`<p class="mt-1 text-[13px] font-semibold text-rose-700">${esc(row.failure)}</p>`:''}
    </section>
    <section>
      <h4 class="mb-2 text-[13px] font-bold">Hospital information</h4>
      <dl class="grid grid-cols-2 gap-x-4 gap-y-2 rounded-lg border border-slate-200 p-3 text-[12px]">
        <div><dt class="text-slate-600">Initial facility</dt><dd class="font-semibold">${esc(row.siteName)} · ${esc(row.location)}</dd></div>
        <div><dt class="text-slate-600">Requested</dt><dd class="font-semibold">${esc(when(row.createdAt))}</dd></div>
        <div><dt class="text-slate-600">Primary contact</dt><dd>${esc(row.contactName)}${row.contactRole?' · '+esc(row.contactRole):''} · +91 ${esc(row.phone)}</dd></div>
        <div><dt class="text-slate-600">Address</dt><dd>${esc(row.address)}</dd></div>
      </dl>
    </section>
    <section class="space-y-2">
      <h4 class="text-[13px] font-bold">Setup and validation</h4>
      <p class="text-[12px] text-slate-600">Setup provisions the hospital database, applies migrations, and checks database identity and permissions. These checks are recorded as one outcome.</p>
      <p class="text-[12px] font-semibold text-slate-800">${evidence?esc(evidence)+' · '+esc(when(validation.occurredAt)):detail?'No validation event recorded.':S.error?'Validation details are unavailable.':'Loading validation result…'}</p>
      ${detail?.accounts.length?`<div class="space-y-1 rounded-lg bg-slate-50 px-3 py-2 text-[12px] text-slate-700"><h5 class="font-bold">Initial accounts</h5>${detail.accounts.map(account).join('')}</div>`:''}
    </section>
    <section>
      <div class="mb-2 flex flex-wrap items-center justify-between gap-2"><h4 class="text-[13px] font-bold">Recent activity</h4>
        ${btn('View Activity Log',{act:'customerActivity',attrs:dataId(row),size:'sm',icon:'history'})}</div>
      ${S.recent?.items.length?`<div class="overflow-hidden rounded-lg border border-slate-200">${activityTable(S.recent.items,true)}</div>`:
        `<p class="text-[12px] text-slate-600">${S.error?'Recent activity is unavailable.':S.recent?'No events recorded for this hospital.':'Loading activity…'}</p>`}
    </section>
    </div>${mFoot(row.status==='active'?'Use a separate browser profile if another hospital is signed in.':'',btn('Close',{act:'close'})+detailAction(row))}`,620);
}
function formDrawer() {
  const entry=(label,name,options={})=>field(label,`<input name="${name}" type="${options.type??'text'}" class="${INPUT} border-slate-200" ${options.attributes??''} ${options.optional?'':'required'}>`,{req:!options.optional,cls:options.cls??''});
  const section=(n,title,sub,icon,fields)=>`<section>${secTitle(n,title,sub,icon)}<div class="grid grid-cols-2 gap-3">${fields}</div></section>`;
  return drawerWrap(`<form id="onboard-form" class="flex h-full min-h-0 flex-col">
    ${mHead('Onboard hospital','Set up one hospital, its initial facility and staff accounts','plus')}
    <div class="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
      ${section(1,'Client details','hospital / group','building-2',
        entry('Client / hospital name','name',{cls:'col-span-2',attributes:'maxlength="100"'})+
        field('Corporate address',`<textarea name="address" class="${INPUT} h-auto resize-none border-slate-200 py-2" rows="2" maxlength="240" required></textarea>`,{req:true,cls:'col-span-2'}))}
      ${section(2,'Initial facility','one facility for this hospital','git-branch',
        entry('Facility name','siteName',{attributes:'maxlength="100"'})+
        entry('Hospital code','code',{attributes:'maxlength="24" pattern="[A-Za-z0-9][A-Za-z0-9\\-]{2,23}"'})+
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
    ${mFoot('Synthetic .test accounts only',btn('Cancel',{act:'close',attrs:'type="button"'})+btn('Submit onboarding request',{v:'primary',icon:'check',attrs:'type="submit"'}))}
    </form>`,700);
}
function actionDialog() {
  const activating=S.modal.action==='activate';
  return modalWrap(`${mHead(activating?'Activate hospital':'Retry provisioning',esc(S.modal.row.name),activating?'power':'rotate-ccw')}
    <p class="px-5 py-4 text-[13px] text-slate-600">${activating?'The worker rechecks database identity, migrations and permissions before allowing staff sign-in.':'Retry checks the existing request and database again. Staff access stays locked until activation succeeds.'}</p>
    <p id="company-form-error" role="alert" class="px-5 text-[13px] text-rose-700"></p>
    ${mFoot('Recorded in Activity Log',btn('Cancel',{act:'close'})+btn(activating?'Confirm activation':'Confirm retry',{v:'primary',act:'confirm'}))}`);
}
function signInView() {
  return `<main class="grid min-h-dvh place-items-center px-5"><form id="company-sign-in" class="w-full max-w-sm space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
    <div class="flex items-center gap-2.5">${LOGO_MARK}<span class="text-[15px] font-bold">LIFE HIS <span class="text-brand">Flash</span></span></div>
    <h1 class="text-[20px] font-semibold">Company Super Admin</h1>
    ${field('Company username or email',`<input class="${INPUT} border-slate-200" name="login" type="text" autocapitalize="none" spellcheck="false" autocomplete="username" required>`)}
    ${field('Password',`<input class="${INPUT} border-slate-200" name="password" type="password" autocomplete="current-password" required>`)}
    ${S.error?`<p role="alert" class="text-[13px] text-rose-700">${esc(S.error)}</p>`:''}
    ${btn('Sign in',{v:'primary',attrs:'type="submit"'})}
    <a href="/" class="block text-sm font-medium text-teal-700 hover:underline">Hospital staff sign-in</a></form></main>`;
}
function screen() {
  return `<div class="mb-3 flex flex-wrap items-center justify-between gap-2.5">
    <div><h1 class="text-[21px] font-semibold tracking-tight text-ink">Super Admin · Hospital onboarding</h1>
    <p class="text-[12.5px] text-slate-600">Provision hospital databases and control staff access.</p></div>
    <nav aria-label="Company workspace" class="flex gap-1 rounded-lg border border-slate-200 bg-white p-0.5">
      ${[['licensing','Hospitals','building-2'],['activity','Activity Log','history']].map(([route,label,icon])=>
      `<button type="button" data-sa="nav" data-r="${route}" aria-current="${S.route===route?'page':'false'}" class="flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[12px] font-semibold ${S.route===route?'bg-slate-900 text-white':'hover:bg-slate-100'}">${ic(icon,'h-3.5 w-3.5')}${label}</button>`).join('')}
    </nav>
  </div>${S.route==='activity'?activityScreen():clientsScreen()}`;
}
const sameAttributes=(left,right)=>['sa','id','r','key'].every(key=>left?.dataset[key]===right.dataset[key]);
function restoreFocus(surface,previous) {
  if(!previous || previous===document.body) return;
  const replacement=previous.id?surface.querySelector('#'+CSS.escape(previous.id)):
    [...surface.querySelectorAll('[data-sa]')].find(node=>previous.dataset.sa && sameAttributes(previous,node));
  replacement?.focus({preventScroll:true});
}
function render() {
  const previous=root.contains(document.activeElement)?document.activeElement:null;
  const at=previous?.id==='q-main'?previous.selectionStart:null;
  const scroll=root.querySelector('[data-main-scroll]')?.scrollTop??0;
  const horizontal=root.querySelector('[data-list-scroll]')?.scrollLeft??0;
  root.innerHTML=S.operator?`<div class="flex h-dvh overflow-hidden">${sidebar()}<div class="flex min-w-0 flex-1 flex-col">
    <header class="flex h-14 shrink-0 items-center gap-2 border-b border-slate-200 bg-white px-4 text-[13px] sm:px-6"><span class="text-slate-500">LIFE HIS Flash</span>${ic('chevron-right','w-3.5 h-3.5 text-slate-300')}<strong>Super Admin</strong></header>
    <main data-main-scroll class="flex-1 overflow-auto px-3 py-4 sm:px-6">
      ${S.error?`<div role="alert" class="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] text-amber-900">
        <span>${esc(S.error)}</span>${btn('Refresh',{act:'refresh',size:'sm',icon:'rotate-ccw'})}</div>`:''}
      ${S.notice?`<p role="status" class="mb-3 rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 text-[12px] text-teal-900">${esc(S.notice)}</p>`:''}
      ${screen()}</main></div></div>`:signInView();
  const main=root.querySelector('[data-main-scroll]'),list=root.querySelector('[data-list-scroll]');
  if(main) main.scrollTop=scroll;
  if(list) list.scrollLeft=horizontal;
  if(!S.modal) restoreFocus(root,previous);
  if(at!==null) root.querySelector('#q-main')?.setSelectionRange(at,at);
  createIcons({icons,attrs:{'stroke-width':1.9}});
}

let modalFocus,refreshing,refreshAgain,mutationVersion=0;
function paintModal({initial=false}={}) {
  if(!S.modal) return;
  const previous=overlay.contains(document.activeElement)?document.activeElement:null;
  const scroll=overlay.querySelector('[data-drawer-scroll]')?.scrollTop??0;
  overlay.innerHTML=S.modal.action==='newClient'?formDrawer():S.modal.action==='detail'?detailDrawer(selectedRow()):actionDialog();
  root.inert=true;
  const dialog=overlay.querySelector('[role="dialog"]');
  const heading=dialog.querySelector('h3');
  heading.id='company-dialog-title';
  heading.tabIndex=-1;
  dialog.setAttribute('aria-labelledby',heading.id);
  const drawer=overlay.querySelector('[data-drawer-scroll]');
  if(drawer) drawer.scrollTop=scroll;
  createIcons({icons,attrs:{'stroke-width':1.9}});
  if(!initial) restoreFocus(overlay,previous);
  if(initial || !overlay.contains(document.activeElement)) (dialog.querySelector('input')??heading).focus();
}
function openModal(modal) {
  if(!S.modal) modalFocus=document.activeElement;
  if(S.detail?.id!==modal.id) {S.detail=null;S.recent=null;}
  S.modal=modal;
  paintModal({initial:true});
}
function closeModal() {
  S.modal=null;
  overlay.replaceChildren();
  root.inert=false;
  if(modalFocus?.isConnected) modalFocus.focus();
  else restoreFocus(root,modalFocus);
  modalFocus=null;
}
function resetSession() {
  closeModal();
  Object.assign(S,{operator:null,rows:[],loaded:false,activity:null,detail:null,recent:null,before:null,
    activityCustomer:'',route:'licensing',q:'',status:'All',notice:'',error:''});
}
const changed=(left,right)=>JSON.stringify(left)!==JSON.stringify(right);
const activityPath=(customerId,before,limit)=>{
  const query=new URLSearchParams({limit:String(limit)});
  if(customerId) query.set('customerId',customerId);
  if(before) query.set('before',before);
  return '/superadmin/activity?'+query;
};
async function refresh({manual=false}={}) {
  const operator=S.operator, modal=S.modal;
  if(!operator || (modal && modal.action!=='detail')) return;
  if(refreshing) {if(manual) refreshAgain=true;return;}
  refreshing=true;
  const {route,activityCustomer,before}=S, version=mutationVersion;
  try {
    const rows=await api('/superadmin/customers');
    if(S.operator!==operator || mutationVersion!==version) return;
    const rowChanged=changed(rows,S.rows);
    const listChanged=rowChanged||!S.loaded||!!S.error;
    Object.assign(S,{rows,loaded:true,error:''});
    if(listChanged) render();
    if(modal?.action==='detail' && S.modal===modal) {
      const row=selectedRow();
      if(row && (manual||changed(S.detail && {
        status:S.detail.status,pendingAction:S.detail.pendingAction,failure:S.detail.failure,
      },{status:row.status,pendingAction:row.pendingAction,failure:row.failure}))) {
        const [detail,recent]=await Promise.all([
          api('/superadmin/customers/'+modal.id),api(activityPath(modal.id,null,6)),
        ]);
        if(S.operator===operator && S.modal===modal) {
          Object.assign(S,{detail,recent});
          modal.seen=true;
          paintModal();
        }
      } else if(listChanged && S.modal===modal) {modal.seen=true;paintModal();}
    }
    if(route==='activity' && (manual||!before||!S.activity) && S.route===route && S.activityCustomer===activityCustomer && S.before===before) {
      const activity=await api(activityPath(activityCustomer,before,25));
      if(S.operator===operator && S.route===route && S.activityCustomer===activityCustomer && S.before===before && changed(activity,S.activity)) {
        S.activity=activity;
        render();
      }
    }
  } catch(error) {
    if(S.operator!==operator || mutationVersion!==version) return;
    if(error.status===401) {resetSession();S.error='Your company session expired. Sign in again.';render();return;}
    const message=S.loaded?'Could not refresh company data. Any displayed information may be out of date.':'Could not load the company directory. Try refreshing.';
    if(S.error!==message) {
      S.error=message;
      render();
      if(S.modal?.action==='detail') {S.modal.seen=true;paintModal();}
    }
  } finally {
    refreshing=false;
    if(refreshAgain) {refreshAgain=false;void refresh({manual:true});}
  }
}
async function mutate(path,body) {
  if(S.busy) return;
  S.busy=true;
  const modal=S.modal;
  const controls=overlay.querySelectorAll('button');
  for(const control of controls) control.disabled=true;
  try {
    const result=await api(path,{method:'POST',body});
    mutationVersion++;
    if(modal.action==='newClient') {
      S.status='All';S.q='';
      S.notice='Onboarding request accepted. Staff access stays locked until activation.';
      S.rows=[result,...S.rows.filter(row=>row.id!==result.id)].slice(0,250);
      openModal({action:'detail',id:result.id});
    } else {
      const pendingAction=modal.action;
      S.rows=S.rows.map(row=>row.id===modal.row.id?{...row,pendingAction}:row);
      S.notice=pendingAction==='activate'?'Activation requested. Staff access opens after validation succeeds.':'Retry requested. The existing hospital setup will be checked again.';
      if(modal.fromDetail) openModal({action:'detail',id:modal.row.id}); else closeModal();
    }
    render();
    await refresh({manual:true});
  } catch(error) {
    if(error.status===401) {resetSession();S.error='Your company session expired. Sign in again.';render();}
    else if(error.code==='CUSTOMER_STATE_CHANGED') {
      openModal({action:'detail',id:modal.row.id});
      S.notice='The hospital status changed before the action was accepted. Review the current status.';
      render();
      await refresh({manual:true});
    } else {
      const message=overlay.querySelector('#company-form-error');
      if(message) {
        message.textContent=error.status && error.status<500?error.message:
          'The request could not be confirmed. Close this window and refresh before trying again.';
        message.tabIndex=-1;
        message.focus();
      }
    }
  } finally {
    S.busy=false;
    for(const control of controls) control.disabled=false;
  }
}
document.addEventListener('submit',async event=>{
  event.preventDefault();
  const form=event.target;
  if(S.busy) return;
  const body=Object.fromEntries(new FormData(form));
  if(form.id==='onboard-form') return mutate('/superadmin/customers',body);
  if(form.id!=='company-sign-in') return;
  S.busy=true;
  try {
    S.operator=await api('/superadmin/auth/sign-in',{body});
    S.error='';
    render();
    await refresh({manual:true});
  } catch(error) {S.error=error.status===401?error.message:'Company sign-in is unavailable. Try again.';render();}
  finally {S.busy=false;}
});

async function openActivity(customerId='',before=null) {
  if(S.modal) closeModal();
  Object.assign(S,{route:'activity',activityCustomer:customerId,before,activity:null});
  render();
  await refresh({manual:true});
}
document.addEventListener('click',async event=>{
  const shellAction=event.target.closest('[data-act]')?.dataset.act;
  if(shellAction==='go') {S.route='licensing';render();return;}
  if(shellAction==='toggleSidebar') {S.collapsed=!S.collapsed;render();return;}
  if(shellAction==='openSwitchUser') {
    try {await api('/superadmin/auth/sign-out',{method:'POST'});resetSession();}
    catch(error) {if(error.status===401) resetSession();else S.error='Could not sign out. Try again.';}
    render();return;
  }
  const button=event.target.closest('[data-sa]');
  if(!button||button.disabled||S.busy) return;
  const {sa:action,id,r,key}=button.dataset;
  if(action==='nav') {
    if(r==='activity') return openActivity();
    S.route=r;render();
  } else if(action==='newClient') openModal({action});
  else if(action==='detail') {openModal({action,id});await refresh({manual:true});}
  else if(action==='activate'||action==='retry') {
    const row=S.rows.find(item=>item.id===id);
    if(!S.error && row && group(row)===(action==='activate'?'ready':'failed')) openModal({action,row,fromDetail:S.modal?.action==='detail'});
  } else if(action==='confirm' && S.modal?.row) {
    await mutate('/superadmin/customers/'+S.modal.row.id+'/'+S.modal.action);
  } else if(action==='close'||(action==='backdrop'&&event.target===button)) closeOrReturn();
  else if(action==='filter') {S.status=key;S.q='';render();}
  else if(action==='clearFilters') {S.q='';S.status='All';render();}
  else if(action==='customerActivity') await openActivity(id);
  else if(action==='older') await openActivity(S.activityCustomer,S.activity?.nextBefore);
  else if(action==='latest') await openActivity(S.activityCustomer);
  else if(action==='refresh') await refresh({manual:true});
});
function closeOrReturn() {
  const modal=S.modal;
  if(modal?.fromDetail) {
    openModal({action:'detail',id:modal.row.id});
    void refresh({manual:true});
  } else closeModal();
}
root.addEventListener('input',event=>{
  if(event.target.id==='q-main') {S.q=event.target.value;render();}
});
root.addEventListener('change',event=>{
  const {id,value}=event.target;
  if(id==='hospital-filter') {S.status=value;render();}
  if(id==='activity-hospital') void openActivity(value);
});
document.addEventListener('keydown',event=>{
  if(S.modal && event.key==='Escape' && !S.busy) closeOrReturn();
  if(S.modal && event.key==='Tab') {
    const controls=[...overlay.querySelectorAll('a[href],button:not(:disabled),input:not(:disabled),textarea:not(:disabled)')];
    if(!controls.length) {event.preventDefault();return;}
    const end=event.shiftKey?controls[0]:controls.at(-1);
    if(document.activeElement===end || !controls.includes(document.activeElement)) {
      event.preventDefault();
      (event.shiftKey?controls.at(-1):controls[0]).focus();
    }
  }
  if(!S.modal && event.key==='/' && !event.target.matches('input,textarea,select')) {
    const search=root.querySelector('#q-main');
    if(search) {event.preventDefault();search.focus();}
  }
});
matchMedia('(max-width: 800px)').addEventListener('change',event=>{
  S.collapsed=event.matches;
  if(S.operator) render();
});
try {S.operator=await api('/superadmin/me');}
catch(error) {if(error.status!==401) S.error='Company sign-in is unavailable. Try again.';}
render();
await refresh();
setInterval(()=>void refresh(),2500);
