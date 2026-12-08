import '../style.css';
import '../service-catalogue.css';
import './preview.css';
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/inter/latin-700.css';
import {btn, esc, ic} from '../ui.js';
import {BadgeIndianRupee, BookOpenText, Building2, LayoutDashboard, LogOut, Menu, Pencil, Plus, ReceiptText, Search, ShieldCheck, X, createIcons} from 'lucide';
import {installServiceCatalogue, servicePath} from '../service-catalogue.js';
import {brandLockup, signature} from './brand.js';
import {centers, departments, hospitals, seed} from './demo-data.js';

const icons = {BadgeIndianRupee, BookOpenText, Building2, LayoutDashboard, LogOut, Menu, Pencil, Plus, ReceiptText, Search, ShieldCheck, X};
const paintIcons = () => createIcons({icons,attrs:{'stroke-width':1.9}});

const root = document.querySelector('#experience');
const dialog = document.querySelector('#record-dialog');
const control = id => document.getElementById(id);
const modal = {};
const records = hospitals.map((_,index)=>seed(index));
let state = {screen:'login',role:'staff',hospital:0,module:'catalogue',collapsed:false};
let pending, replay, selectedRecord, noticeTimer, moduleLoading = false;
let session;
try {
  const restored = JSON.parse(sessionStorage.getItem('zoe-preview-session'));
  if (['staff','company'].includes(restored?.role) && hospitals[restored.hospital]) session = restored;
} catch { /* The preview starts at sign-in if storage is unavailable. */ }

function storeSession(value) {
  session = value;
  try {
    if (value) sessionStorage.setItem('zoe-preview-session',JSON.stringify(value));
    else sessionStorage.removeItem('zoe-preview-session');
  } catch { /* The active preview still works without storage. */ }
}

function responseMode() { return control('response').value; }
function showNotice(text) {
  clearTimeout(noticeTimer);
  control('notice').textContent = text;
  if (text) noticeTimer = setTimeout(()=>showNotice(''),2800);
}

function cancelPending() {
  pending?.abort();
  pending = undefined;
  moduleLoading = false;
}

function wait(ms,signal) {
  return new Promise((resolve,reject)=>{
    if (signal?.aborted) return reject(signal.reason);
    const abort = () => { clearTimeout(timer); reject(signal.reason); };
    const timer = setTimeout(()=>{
      signal?.removeEventListener('abort',abort);
      resolve();
    },ms);
    signal?.addEventListener('abort',abort,{once:true});
  });
}

async function simulatedRequest(mode,signal) {
  if (mode !== 'fast') await wait(mode === 'slow' ? 1550 : 500,signal);
  if (mode === 'fail') throw new Error('The connection was interrupted.');
}

async function api(url) {
  if (url.endsWith('/options')) return {departments,centers,groups:[]};
  const hospital = state.hospital;
  const params = new URLSearchParams(url.split('?')[1]);
  const mode = moduleLoading?'fast':responseMode();
  const visibleCatalogue = control('workspace-content')?.querySelector('.service-catalogue');
  if (mode !== 'fast' && visibleCatalogue) {
    visibleCatalogue.setAttribute('aria-busy','true');
    const status = visibleCatalogue.querySelector('.service-footer [role="status"]');
    if (status) status.textContent = 'Updating services…';
  }
  await simulatedRequest(mode);
  const rows = records[hospital];
  const query = (params.get('q')??'').trim().toLowerCase();
  const active = params.get('active');
  const classification = params.get('classification');
  const department = params.get('departmentId');
  const filtered = rows.filter(row=>
    (!query || `${row.code} ${row.name}`.toLowerCase().includes(query)) &&
    (!classification || row.classification===classification) &&
    (!department || row.departmentId===department) &&
    (active===null || String(row.active)===active));
  const page = Number(params.get('page')??1);
  const pageSize = 50;
  return {items:filtered.slice((page-1)*pageSize,page*pageSize),page,pageSize,total:filtered.length,
    active:rows.filter(row=>row.active).length,inactive:rows.filter(row=>!row.active).length};
}

async function mutate(path,body,refresh,message) {
  if (pending) return;
  const action = new AbortController();
  pending = action;
  const button = dialog.querySelector('button[type="submit"]');
  const error = dialog.querySelector('.form-error');
  if (button) { button.disabled = true; button.textContent = 'Saving…'; }
  if (error) error.textContent = '';
  try {
    await simulatedRequest(responseMode(),action.signal);
    if (action.signal.aborted) return;
    const rows = records[state.hospital];
    const id = path.slice(servicePath.length).split('/')[1];
    const current = rows.find(row=>row.id===id);
    if (body.code && rows.some(row=>row.id!==id && row.code.toLowerCase()===body.code.trim().toLowerCase())) {
      throw new Error('This service code is already in use.');
    }
    const saved = {...current,...body,id:id??crypto.randomUUID(),revision:(current?.revision??0)+1};
    if (body.departmentId) saved.departmentName = departments.find(unit=>unit.id===body.departmentId).name;
    if (body.centerId) saved.centerName = centers.find(unit=>unit.id===body.centerId).name;
    if (current) rows.splice(rows.indexOf(current),1,saved);
    else rows.unshift(saved);
    selectedRecord = saved.id;
    pending = undefined;
    dialog.close();
    await refresh();
    if (state.screen!=='workspace') return;
    showNotice(`${message} in this preview.`);
    setTimeout(()=>{if(selectedRecord===saved.id) selectedRecord=undefined;},1300);
  } catch (error) {
    if (!action.signal.aborted) {
      const output = dialog.querySelector('.form-error');
      if (dialog.open && output) output.textContent = error.message;
      else showNotice(error.message);
    }
  } finally {
    if (pending===action) pending = undefined;
    if (button && dialog.open) { button.disabled=false; button.textContent='Save service'; }
  }
}

const catalogue = installServiceCatalogue({
  api,esc,ic,btn:(label,options)=>btn(label,{...options,action:options.act}),MODALS:modal,
  modalWrap:content=>content,
  modalHead:title=>`<header class="dialog-header"><h2 id="record-title">${esc(title)}</h2><button type="button" class="icon-button" data-action="closeModal" aria-label="Close">${ic('x')}</button></header><p class="form-error" role="alert"></p>`,
  openModal:key=>{
    dialog.innerHTML=modal[key]();
    dialog.setAttribute('aria-labelledby','record-title');
    dialog.showModal();
    paintIcons();
    dialog.querySelector('input[name="code"]')?.focus();
  },
  rerender:renderContent,mutate,canWrite:()=>true,
  isOpen:()=>state.screen==='workspace'&&state.role==='staff'&&state.module==='catalogue'&&!moduleLoading,
});

function entrance(message='Preparing workspace') {
  return `<main class="entrance" aria-label="${message}">${signature(control('motion').value)}
    <p role="status">${message}</p><button class="entrance-cancel" data-action="cancel">Cancel</button></main>`;
}

function login() {
  const company = state.role==='company';
  return `<main class="login" data-layout="${control('layout').value}">
    <div class="login-art" aria-hidden="true">
      <div class="architecture"><i></i><i></i><i></i><i></i></div>
      <span class="art-lockup">${brandLockup()}</span>
      <span class="art-label">Hospital information system</span>
    </div>
    <section class="login-panel" aria-labelledby="login-heading">
      <div class="login-inner">
        ${brandLockup()}
        <h1 id="login-heading">${company?'Company sign-in':'Staff sign-in'}</h1>
        <form id="signin">
          <label>${company?'Company username or email':'Staff username or email'}<input name="login" required autocomplete="off" autocapitalize="none" spellcheck="false"></label>
          <label>Password<input type="password" name="password" required autocomplete="off"></label>
          <p class="auth-error" role="alert">${esc(state.error??'')}</p>
          <button class="primary" type="submit">Sign in</button>
        </form>
        <button class="demo-button" type="button" data-action="fill">Use demo credentials</button>
        <div class="login-foot"><span>Synthetic preview</span><button type="button" data-action="role">${company?'Staff sign-in':'Company operator sign-in'}</button></div>
      </div>
    </section>
  </main>`;
}

const staffNav = [
  ['dashboard','Dashboard','layout-dashboard'],
  ['catalogue','Services & Tariff','receipt-text'],
  ['accounts','Accounts','book-open-text'],
];
const companyNav = [
  ['dashboard','Overview','layout-dashboard'],
  ['customers','Clients & Licensing','building-2'],
];

function workspace() {
  const company = state.role==='company';
  const items = company?companyNav:staffNav;
  const context = company?'Company Super Admin':'Hospital workspace';
  return `<div class="workspace ${state.collapsed?'is-collapsed':''}">
    <header class="topbar"><div class="shell-brand">${brandLockup()}</div>
      <button class="icon-button sidebar-toggle" type="button" data-action="sidebar" aria-label="${state.collapsed?'Expand':'Collapse'} sidebar" aria-expanded="${!state.collapsed}" aria-controls="workspace-nav">${ic('menu')}</button>
      <div class="workspace-context">${ic(company?'shield-check':'building-2')}<span>${esc(context)}</span></div>
      ${company?'':`<label class="switcher"><span class="sr-only">Switch hospital</span><select id="hospital">${hospitals.map((name,index)=>`<option value="${index}" ${index===state.hospital?'selected':''}>${name}</option>`).join('')}</select></label>`}
      <button class="signout" type="button" data-action="logout">${ic('log-out')}<span>Sign out</span></button>
    </header>
    <nav class="workspace-nav" id="workspace-nav" aria-label="${company?'Company':'Hospital'} navigation">
      ${items.map(([id,label,icon])=>`<button type="button" title="${label}" aria-label="${label}" data-module="${id}" ${state.module===id?'aria-current="page"':''}>${ic(icon)}<span>${label}</span></button>`).join('')}
      <span class="workspace-preview">Synthetic preview</span>
    </nav>
    <main id="workspace-content" data-scroll="main" tabindex="-1"></main>
  </div>`;
}

function content() {
  if (moduleLoading) return `<div class="module-loading" role="status"><p>Loading workspace…</p><div></div><div></div><div></div></div>`;
  if (state.moduleError) return `<section class="content-card"><h1>Could not load this workspace</h1><p>Check the connection, then try again.</p><button class="primary" data-action="retry">Retry</button></section>`;
  if (state.role==='company') return `<section class="summary-view"><h1>${state.module==='customers'?'Clients & Licensing':'Company overview'}</h1>
    <p>Company Super Admin · Synthetic directory</p>
    <div class="content-card company-list"><h2>Hospitals</h2>
    ${hospitals.map(name=>`<div><span>${ic('building-2')}${name}</span><span class="company-status">Active</span></div>`).join('')}</div>
    </section>`;
  if (state.module==='catalogue') return `<div class="service-master-page">${catalogue.heading()}${catalogue.view()}</div>`;
  if (state.module==='accounts') return `<section class="summary-view"><h1>Accounts</h1><p>Chart of accounts · Synthetic snapshot</p>
    <div class="content-card"><h2>Finance masters</h2><div class="summary-row">Group Master <strong>8 groups</strong></div><div class="summary-row">Ledger Master <strong>5 ledgers</strong></div></div></section>`;
  return `<section class="summary-view"><h1>Dashboard</h1><p>${hospitals[state.hospital]} · Synthetic snapshot</p>
    <div class="content-card"><h2>Administration</h2><p>Review the hospital’s synthetic services and tariffs.</p><button class="primary" data-module="catalogue">Open services & tariffs</button></div></section>`;
}

function renderContent() {
  const target = control('workspace-content');
  if (!target) return;
  const active = document.activeElement;
  const restoreId = target.contains(active)?active.id:'';
  const selection = restoreId && active instanceof HTMLInputElement ? [active.selectionStart,active.selectionEnd] : null;
  target.innerHTML = content();
  if (selectedRecord) {
    const row=Array.from(target.querySelectorAll('[data-service-edit]')).find(item=>item.dataset.serviceEdit===selectedRecord);
    row?.closest('tr')?.classList.add('record-updated');
  }
  paintIcons();
  if (restoreId) {
    const restored = control(restoreId);
    restored?.focus({preventScroll:true});
    if (selection?.[0]!=null) restored?.setSelectionRange(...selection);
  }
}

function render() {
  root.innerHTML = state.screen==='workspace'?workspace():state.screen==='entrance'?entrance():login();
  if (state.screen==='workspace') renderContent();
  else paintIcons();
}

async function openModule(module,focusContent=true) {
  cancelPending();
  const controller = new AbortController();
  pending = controller;
  state.module = module;
  state.moduleError = false;
  moduleLoading = true;
  const mode = responseMode();
  for (const button of root.querySelectorAll('.workspace-nav [data-module]')) {
    if (button.dataset.module === module) button.setAttribute('aria-current','page');
    else button.removeAttribute('aria-current');
  }
  if (mode !== 'fast') renderContent();
  try {
    await simulatedRequest(mode,controller.signal);
    if (controller.signal.aborted) return;
    if (module==='catalogue') await catalogue.open();
  } catch {
    if (!controller.signal.aborted) state.moduleError = true;
  } finally {
    if (pending===controller) {
      pending = undefined;
      moduleLoading = false;
      renderContent();
      if (focusContent) control('workspace-content')?.focus({preventScroll:true});
    }
  }
}

async function enter(credentials,mode=responseMode()) {
  cancelPending();
  const controller = new AbortController();
  pending = controller;
  if (mode==='slow') {
    state.screen='entrance';
    render();
  }
  try {
    await simulatedRequest(mode,controller.signal);
    if (controller.signal.aborted) return;
    storeSession(credentials);
    Object.assign(state,credentials,{screen:'workspace',error:'',moduleError:false});
    if (state.role==='staff') {
      moduleLoading=true;
      render();
      await catalogue.open();
    }
    if (controller.signal.aborted) return;
    state.module=state.role==='company'?'dashboard':'catalogue';
    moduleLoading=false;
    render();
    control('workspace-content')?.focus({preventScroll:true});
  } catch {
    if (controller.signal.aborted) return;
    state.screen='login';
    state.error='Could not connect. Try signing in again.';
    render();
    control('signin')?.elements.login.focus();
  } finally {
    if (pending===controller) pending=undefined;
  }
}

function backToLogin(message='') {
  cancelPending();
  if (dialog.open) dialog.close();
  storeSession(null);
  state.screen='login';
  state.error=message;
  showNotice('');
  render();
  control('signin').elements.login.focus();
}

document.addEventListener('submit',event=>{
  if (event.target.id!=='signin') return;
  event.preventDefault();
  if (pending) return;
  const form=event.target;
  const {login,password}=Object.fromEntries(new FormData(form));
  if (login.toLowerCase().trim()!==(state.role==='company'?'operator.demo':'staff.demo') || password!=='ZoePreview12!') {
    form.querySelector('.auth-error').textContent='These details do not match the synthetic account. Use demo credentials to try again.';
    return;
  }
  form.querySelector('.primary').textContent='Signing in…';
  form.querySelector('.primary').disabled=true;
  void enter({role:state.role,hospital:state.hospital});
});

dialog.addEventListener('close',()=>{if(dialog.querySelector('button[disabled]')) cancelPending();});
document.addEventListener('click',event=>{
  const button=event.target.closest('button');
  if (!button) return;
  if (button.dataset.module) { void openModule(button.dataset.module); return; }
  switch (button.dataset.action) {
    case 'fill': {
      const form=control('signin');
      form.elements.login.value=state.role==='company'?'operator.demo':'staff.demo';
      form.elements.password.value='ZoePreview12!';
      form.querySelector('.primary').focus();
      break;
    }
    case 'role':
      cancelPending(); state.role=state.role==='staff'?'company':'staff'; state.error=''; render();
      control('signin').elements.login.focus(); break;
    case 'sidebar':
      state.collapsed=!state.collapsed;
      root.querySelector('.workspace').classList.toggle('is-collapsed',state.collapsed);
      button.setAttribute('aria-expanded',String(!state.collapsed));
      button.setAttribute('aria-label',state.collapsed?'Expand sidebar':'Collapse sidebar');
      break;
    case 'logout': backToLogin(); break;
    case 'expire':
      document.querySelector('#review details').open=false;
      backToLogin('Your preview session expired. Sign in again.');
      break;
    case 'cancel': backToLogin(); break;
    case 'retry': if (responseMode()==='fail') control('response').value='fast'; void openModule(state.module); break;
    case 'closeModal': dialog.close(); break;
    case 'initial':
      document.querySelector('#review details').open=false;
      void enter(session??{role:state.role,hospital:state.hospital},'slow');
      break;
    case 'replay': {
      replay?.remove();
      replay = document.createElement('dialog');
      replay.className='replay';
      replay.setAttribute('aria-label','Signature replay');
      replay.innerHTML=`${signature(control('motion').value)}<form method="dialog"><button class="entrance-cancel">Close replay</button></form>`;
      document.body.append(replay);
      const activeReplay = replay;
      replay.addEventListener('close',()=>activeReplay.remove(),{once:true});
      replay.showModal();
      break;
    }
  }
});

document.addEventListener('change',event=>{
  if (event.target.id==='layout'&&state.screen==='login') {
    root.querySelector('.login').dataset.layout=event.target.value;
  }
  if (event.target.id==='reduce') document.documentElement.dataset.reduce=String(event.target.checked);
  if (event.target.id==='hospital') {
    state.hospital=Number(event.target.value);
    storeSession({role:state.role,hospital:state.hospital});
    void openModule(state.module);
  }
});

render();
if (session) void enter(session,'fast');
