import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-500.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/inter/latin-700.css';
import '@fontsource/jetbrains-mono/latin-500.css';
import './style.css';
import './zoe-brand.css';
import {beginAuroraLoading} from './zoe-brand.js';
import { createAccounts, isAccountsMasterRoute } from './accounts.js';
import { createCenterManager } from './service-centers.js';
import { api, newRetryKey, RequestError, setApiStaff } from './http.js';
import { btn, esc, ic, nav, opTabs, pageHead, drawIcons } from './ui.js';
import { appointmentTabs, createScheduling } from './scheduling.js';
import { blankForm, registrationView, queueView, queueSide } from './registration.js';
import { dashboard, futureModule, handoffView, mastersView, shell, signInView } from './shell.js';
import { workbenchPreview, workbenchView } from './workbench.js';

const root = document.querySelector('#app');
const view = 'op.registration.view';
const create = 'op.registration.create';
const can = permission => state.staff?.permissions.includes(permission) ?? false;
const routeFromUrl = () => {
  const hash=location.hash.slice(1);
  return isAccountsMasterRoute(hash)||nav.some(item=>item[0]===hash) ? hash : 'dashboard';
};
const openTab = label => label === 'OP Registration' || label === 'Token Queue' || appointmentTabs.includes(label);
const retryStorage = staff => 'lifehis.registration-command.' + (staff.tenantId?staff.tenantId+'.':'') + staff.facilityId + '.' + staff.id;
const modal = document.querySelector('#dialog');
const centerManager=createCenterManager({render,scope:()=>state.staff,can,dialog,modal,safeMessage});
const accounts=createAccounts({render,scope:()=>state.staff,can,safeMessage,navigate});
const staffChannel = new BroadcastChannel('lifehis.staff-session');
const state = {
  staff:null, route:routeFromUrl().split('/')[0], tab:'OP Registration', options:null, queue:null, masters:null,
  form:blankForm(), searchTerm:'', searchOutcome:null, collapsed:false, signingIn:false, submitting:false,
  pendingKey:null, consultantQueue:null, consultantQueueError:null, queueDoctor:'',
};
const scheduling=createScheduling({render,can,scope:()=>state.staff,printToken,openTokenQueue,
  showAppointments:()=>{state.tab='OP Appointments';render();}});
let laneRequest=0;
let globalSearchSequence=0;
let mobileSearchSequence=0;
let globalTimer;
let mobileTimer;

function opView() {
  const allowed = can(view) || can('op.queue.view') || can('op.appointments.view');
  if (!allowed) return pageHead('OP Management','Registration and token queue') + '<p class="alert">Your staff role cannot access this workspace.</p>';
  const actions = btn('Print token slip',{action:'print-token',icon:'printer',disabled:!state.result}) +
    (can(create) ? btn('New registration',{action:'new-registration',icon:'user-plus',primary:true}) : '');
  const tabs = `<div class="grid grid-cols-2 gap-2 md:grid-cols-5" role="group" aria-label="OP features">${opTabs.map(([label,icon])=>{
    const active = state.tab === label;
    const disabled = (label === 'OP Registration' && !can(view)) || (label === 'Token Queue' && !can('op.queue.view')) ||
      (appointmentTabs.includes(label) && !can('op.appointments.view'));
    return `<button type="button" id="op-tab-${label.toLowerCase().replaceAll(/[^a-z]+/g,'-')}" data-action="op-tab" data-value="${esc(label)}" aria-pressed="${active}" ${disabled?'disabled':''}
      class="module-tab ${active?'module-tab-active':''} disabled:cursor-not-allowed disabled:opacity-50">${ic(icon)}${esc(label)}${openTab(label) ? '' : '<span class="badge" aria-hidden="true">Later</span>'}</button>`;
  }).join('')}</div>`;
  const readOnlyLinks = !can(create) && (can('patient.search') || can('op.appointments.view') || can('op.queue.view'))
    ? `<section class="card mt-3 p-4">
      ${can('patient.search')?'<p class="mb-2 text-sm text-slate-600">Use the search bar to open a patient in this facility.</p>':''}
      <div class="flex flex-wrap gap-2">
        ${can('op.appointments.view')?btn('Review appointments',{action:'review-appointments',icon:'calendar-days'}):''}
        ${can('op.queue.view')?btn('Review token queue',{action:'open-queue',icon:'list-ordered'}):''}
      </div></section>`:'';
  const content = state.tab === 'OP Registration' ? registrationView(state,can(create),can('op.queue.view'))+readOnlyLinks
    : state.tab === 'Token Queue' ? `<div class="mt-5">${currentQueueView()}</div>`
    : appointmentTabs.includes(state.tab) ? scheduling.view(state.tab)
      : '<p class="card mt-5 p-5">' + esc(state.tab) + ' is unavailable in Slice 1 and Slice 2.</p>';
  return pageHead('OP Management','Registration, appointments and today’s token queue',actions) + tabs + content;
}

function contents() {
  if (state.route === 'op') return opView();
  if (state.route === 'dashboard') return dashboard(state,can);
  if (state.route === 'op-billing') return handoffView(state);
  if (state.route === 'accounts') return accounts.view();
  if (state.route === 'workbench') return workbenchView();
  if (state.route === 'admin') return can('admin.service-centers.view') ? centerManager.view() : mastersView(state,can);
  return futureModule(state.route);
}

function render() {
  const oldFocus = document.activeElement?.id;
  const scroll = document.querySelector('#main')?.scrollTop ?? 0;
  root.removeAttribute('aria-busy');
  root.innerHTML = state.staff ? shell(state,contents(),can) : signInView(state.signInError);
  if (state.staff) {
    document.querySelector('#main').scrollTop=scroll;
    renderSearch();
    renderMobileHint();
  }
  accounts.decorate();
  if (oldFocus) document.getElementById(oldFocus)?.focus({preventScroll:true});
  drawIcons();
}

function safeMessage(error) {
  return error instanceof RequestError
    ? error.message + (error.requestId ? ' Reference ' + error.requestId + '.' : '')
    : 'The server could not be reached. Check your connection and retry.';
}

async function loadOptions(requireReselection = false) {
  const operator=state.staff;
  try {
    const data=await api('/op/registration-options');
    if (state.staff !== operator) return;
    state.options=data;
    if (!data.departments.some(item=>item.id===state.form.departmentId)) {
      const defaults=blankForm(data);
      state.form={...state.form,departmentId:defaults.departmentId,consultantId:requireReselection ? '' : defaults.consultantId};
    } else if (!data.consultants.some(item=>item.id===state.form.consultantId && item.departmentId===state.form.departmentId)) {
      state.form.consultantId=requireReselection ? '' : data.consultants.find(item=>item.departmentId===state.form.departmentId)?.id ?? '';
    }
    state.optionsError=null;
  } catch (error) {
    if (state.staff !== operator) return;
    state.optionsError=safeMessage(error);
  }
  if (state.route === 'op') render();
}

async function loadDashboard() {
  const operator=state.staff;
  if (!can('dashboard.view') || state.dashboardLoading) return;
  state.dashboardLoading=true;
  state.dashboardError=null;
  render();
  try {
    const data=await api('/dashboard/summary');
    if (operator===state.staff) state.dashboard=data;
  } catch (error) {
    if (operator===state.staff) state.dashboardError=safeMessage(error);
  } finally {
    if (operator===state.staff) {
      state.dashboardLoading=false;
      if (state.route==='dashboard') render();
    }
  }
}

async function loadQueue(consultant) {
  const operator=state.staff;
  try {
    const data=await api('/op/queue' + (consultant ? '?consultantId=' + encodeURIComponent(consultant) : ''));
    if (state.staff !== operator) return;
    if (consultant) {
      if (state.result?.consultant.id!==consultant) return;
      state.consultantQueue=data;
      state.consultantQueueError=null;
      const card = document.querySelector('#consultant-queue');
      if (card) card.innerHTML=queueSide(data,consultant,state.result.token.code);
      return;
    }
    state.queue=data;
    state.queueError=null;
  } catch (error) {
    if (state.staff !== operator) return;
    if (consultant) {
      if (state.result?.consultant.id!==consultant) return;
      state.consultantQueueError=safeMessage(error);
      const card=document.querySelector('#consultant-queue');
      if (card) card.textContent=state.consultantQueueError;
      return;
    }
    state.queueError=safeMessage(error);
  }
  if (state.route==='dashboard' || (state.route==='op' && state.tab==='Token Queue')) render();
}

function currentQueueView() {
  const doctor=state.queueDoctor;
  const doctors=new Map((state.options?.consultants ?? []).map(row=>[row.id,row.name]));
  for (const row of state.queue?.items ?? []) doctors.set(row.consultantId,row.consultantName);
  const manage=can('op.queue.manage') ? {doctor,doctors,busy:state.queueBusy,notice:state.queueNotice} : null;
  return queueView(doctor ? state.queueLane : state.queue,state.staff.timeZone,doctor ? state.queueLaneError : state.queueError,manage);
}

async function loadQueueLane() {
  const doctor=state.queueDoctor;
  if (!doctor) return loadQueue();
  const operator=state.staff, request=++laneRequest;
  try {
    const data=await api('/op/queue?consultantId='+encodeURIComponent(doctor));
    if (operator!==state.staff || request!==laneRequest || doctor!==state.queueDoctor) return;
    state.queueLane=data;
    state.queueLaneError=null;
  } catch(error) {
    if (operator!==state.staff || request!==laneRequest || doctor!==state.queueDoctor) return;
    state.queueLaneError=safeMessage(error);
  }
  if (state.route==='op' && state.tab==='Token Queue') render();
}

async function changeToken(button) {
  if (state.queueBusy || !can('op.queue.manage') || !state.queueDoctor) return;
  const row=state.queueLane?.items.find(item=>item.id===button.dataset.tokenId);
  if (!row) return;
  const operator=state.staff;
  state.queueBusy=true;
  state.queueNotice=null;
  render();
  try {
    const result=await api('/op/queue/actions',{body:{consultantId:row.consultantId,tokenId:row.id,
      revision:row.revision,action:button.dataset.command}});
    if (operator!==state.staff) return;
    state.queueNotice={text:row.code+' · '+result.status+(button.dataset.command==='Skip'?' · moved to the back':'')};
  } catch(error) {
    if (operator!==state.staff) return;
    state.queueNotice={error:true,text:safeMessage(error)};
  }
  await loadQueueLane();
  if (operator!==state.staff) return;
  state.queueBusy=false;
  render();
}

async function loadMasters() {
  const operator=state.staff;
  try {
    const data=await api('/admin/core-masters');
    if (state.staff !== operator) return;
    state.masters=data;
    state.mastersError=null;
  } catch (error) {
    if (state.staff !== operator) return;
    state.mastersError=safeMessage(error);
  }
  if (state.route==='admin') render();
}

function hydrate() {
  if (state.route==='dashboard') void loadDashboard();
  if (state.route==='accounts') void accounts.load();
  if ((state.route === 'op' || state.route === 'dashboard') && can('op.queue.view')) void loadQueue();
  if (state.route==='op' && can(view) && !state.options) void loadOptions();
  if (state.route==='op' && state.result && can('op.queue.view')) void loadQueue(state.result.consultant.id);
  if (state.route==='op' && can('op.appointments.view') && appointmentTabs.includes(state.tab)) void scheduling.load();
  if (state.route==='op' && state.tab==='Token Queue' && state.queueDoctor) void loadQueueLane();
  if (state.route==='admin') {
    if (can('admin.service-centers.view')) void centerManager.load();
    else if (can('admin.masters.view')) void loadMasters();
  }
}

function navigate(destination) {
  const [route,subpage]=destination.split('/');
  if (route==='admin' && ['admin.services.view','admin.groups.view','admin.service-centers.view','admin.departments.view','admin.roles.manage','admin.audit.view','admin.configuration.manage'].some(can)) {
    location.replace('/reference-admin.html#admin');
    return;
  }
  modal.close();
  state.route=route;
  accounts.setPage(route==='accounts'?subpage:null);
  if (route==='op' && state.tab==='OP Registration' && !can(view)) state.tab=can('op.queue.view') ? 'Token Queue' : 'OP Appointments';
  if (location.hash !== '#'+destination) history.pushState(null,'','#'+destination);
  render();
  document.querySelector('#main')?.scrollTo(0,0);
  hydrate();
}

function newRegistration() {
  if (!can(create) || state.submitting) return;
  state.tab='OP Registration';
  state.form=blankForm(state.options);
  state.result=null;
  state.consultantQueue=null;
  state.consultantQueueError=null;
  state.formError=null;
  state.canDiscardKey=false;
  state.mobileMatches=null;
  mobileSearchSequence++;
  navigate('op');
  document.querySelector('#reg-mobile')?.focus();
}

function openTokenQueue(consultantId='') {
  if (!can('op.queue.view') || state.queueBusy) return;
  state.queueDoctor=consultantId;
  state.queueLane=null;
  state.queueLaneError=null;
  state.queueNotice=null;
  state.tab='Token Queue';
  navigate('op');
}

function setRetry(key) {
  state.pendingKey=key;
  const storageKey=retryStorage(state.staff);
  if (key) sessionStorage.setItem(storageKey,key);
  else sessionStorage.removeItem(storageKey);
}

function useStaff(staff) {
  state.staff=staff;
  setApiStaff(staff);
  state.pendingKey=sessionStorage.getItem(retryStorage(staff));
}

function clearStaff(message) {
  clearSearch();
  scheduling.reset();
  centerManager.reset();
  accounts.reset();
  laneRequest++;
  mobileSearchSequence++;
  clearTimeout(mobileTimer);
  modal.close();
  modal.replaceChildren();
  setApiStaff(null);
  Object.assign(state,{staff:null,pendingKey:null,form:blankForm(),result:null,handoff:null,handoffPayment:null,
    consultantQueue:null,consultantQueueError:null,submitting:false,
    queueDoctor:'',queueLane:null,queueLaneError:null,queueNotice:null,queueBusy:false,
    selectedPatient:null,options:null,masters:null,queue:null,banner:null,tab:'OP Registration',
    mobileMatches:null,formError:null,optionsError:null,mastersError:null,queueError:null,
    dashboard:null,dashboardError:null,dashboardLoading:false,canDiscardKey:false,signInError:message});
  render();
}

function dobToIso(raw) {
  if (!raw.trim()) return undefined;
  const value=raw.trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!value) throw new Error('Enter date of birth as DD/MM/YYYY.');
  return value[3]+'-'+value[2]+'-'+value[1];
}

function requestBody(form) {
  if (!form.firstName.trim()) throw new Error('Enter the first name.');
  if (!/^[0-9 -]+$/.test(form.mobile) || form.mobile.replace(/[ -]/g,'').length !== 10) {
    throw new Error('Enter a valid 10-digit mobile number.');
  }
  const age=Number(form.age);
  if (!/^\d+$/.test(form.age) || !Number.isInteger(age) || age<0 || age>130) throw new Error('Enter an age from 0 to 130.');
  if (!form.consultantId) throw new Error('Select a consultant.');
  return {
    firstName:form.firstName,lastName:form.lastName,mobile:form.mobile,age,
    birthDate:dobToIso(form.birthDate),sex:form.sex,address:form.address,category:form.category,
    bloodGroup:form.bloodGroup==='Not recorded' ? undefined : form.bloodGroup,
    departmentId:form.departmentId,consultantId:form.consultantId,visitMode:form.visitMode,
  };
}

async function submitRegistration(form) {
  if (state.submitting || state.result || !can(create)) return;
  state.form={...state.form,...Object.fromEntries(new FormData(form))};
  state.formError=null;
  state.canDiscardKey=false;
  let body;
  try {
    body=requestBody(state.form);
  } catch (error) {
    state.formError=error.message;
    render();
    document.querySelector('#registration-error')?.focus();
    return;
  }
  const operator=state.staff;
  setRetry(state.pendingKey ?? newRetryKey());
  state.submitting=true;
  render();
  try {
    const committed=await api('/patients/registrations',{body,key:state.pendingKey});
    if (operator !== state.staff) return;
    state.result=committed;
    setRetry(null);
  } catch (error) {
    if (operator !== state.staff) return;
    state.formError=safeMessage(error);
    if (['INVALID_INPUT','INVALID_REGISTRATION','CONSULTANT_UNAVAILABLE'].includes(error.code)) setRetry(null);
    if (error.code==='CONSULTANT_UNAVAILABLE') {
      state.form.consultantId='';
      void loadOptions(true);
    }
    if (error.code==='IDEMPOTENCY_CONFLICT') state.canDiscardKey=true;
  } finally {
    if (operator === state.staff) {
      state.submitting=false;
      render();
      if (state.formError) document.querySelector('#registration-error')?.focus();
      if (state.result) void loadQueue(state.result.consultant.id);
    }
  }
}

function renderSearch() {
  const target=document.querySelector('#search-results');
  if (!target) return;
  const outcome = state.searchOutcome;
  if (!outcome || state.searchTerm.trim().length < 2) {
    target.innerHTML='';
    return;
  }
  const itemMarkup = outcome.items?.map((item,i)=>`<div class="flex items-center gap-2 border-b border-slate-100 px-3 py-2">
    <div class="min-w-0 flex-1"><strong class="block truncate">${esc(item.name)}</strong><span class="text-[11px] text-slate-500">${esc(item.uhid)} · ${esc(item.mobile)}</span></div>
    <button type="button" class="btn px-2 text-[11px]" data-action="search-patient" data-index="${i}">View patient</button>
  </div>`).join('');
  target.innerHTML=`<div class="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg">${itemMarkup ||
    `<p class="px-3 py-3 text-[12px] text-slate-600">${esc(outcome.message ?? 'No patient matches.')}</p>`}${outcome.hasMore ? '<p class="px-3 py-2 text-slate-500">Refine the name or search by full UHID.</p>' : ''}</div>`;
}

function clearSearch() {
  state.searchTerm='';
  state.searchOutcome=null;
  globalSearchSequence++;
  clearTimeout(globalTimer);
  const input=document.querySelector('#gsearch');
  if (input) input.value='';
  renderSearch();
}

function updateSearch(value) {
  state.searchTerm=value;
  state.searchOutcome=null;
  const sequence = ++globalSearchSequence;
  const term=value.trim();
  clearTimeout(globalTimer);
  renderSearch();
  if (term.length < 2) return;
  globalTimer=setTimeout(async()=>{
    try {
      const data=await api('/patients/search',{body:{term}});
      if (sequence === globalSearchSequence) state.searchOutcome=data;
    } catch(error) {
      if (sequence === globalSearchSequence) state.searchOutcome={message:safeMessage(error)};
    }
    if (sequence === globalSearchSequence) renderSearch();
  },250);
}

function renderMobileHint() {
  const target=document.querySelector('#mobile-hint span');
  if (!target || !state.mobileMatches) return;
  if (state.mobileMatches === 'failed') target.textContent='Mobile lookup is unavailable. Verify the patient before registering.';
  else target.textContent=state.mobileMatches.items.length
    ? 'An existing patient uses this mobile number. Verify identity before registering.'
    : 'No existing patient found for this mobile number.';
}

function updateMobileHint(value) {
  state.mobileMatches=null;
  const sequence=++mobileSearchSequence;
  clearTimeout(mobileTimer);
  const target=document.querySelector('#mobile-hint span');
  if (target) target.textContent='Mobile lookup is a duplicate hint. Verify patient identity before registering.';
  if (!can('patient.search') || !/^[0-9 -]+$/.test(value) || value.replace(/[ -]/g,'').length !== 10) return;
  mobileTimer=setTimeout(async()=>{
    try {
      const data=await api('/patients/search',{body:{term:value}});
      if (sequence===mobileSearchSequence) state.mobileMatches=data;
    } catch {
      if (sequence===mobileSearchSequence) state.mobileMatches='failed';
    }
    if (sequence===mobileSearchSequence) renderMobileHint();
  },350);
}

function dialog(markup) {
  modal.innerHTML=markup;
  drawIcons();
  if (!modal.open) modal.showModal();
}

function printToken(item) {
  if (!item) return;
  dialog(`<div class="border-b border-slate-200 p-4"><h2 id="dialog-title" class="text-lg font-semibold">Token slip preview</h2></div>
    <div class="bg-slate-50 p-5">
      <div id="print-slip" class="mx-auto max-w-65 rounded-md border border-slate-200 bg-white p-4 text-center">
        <div class="font-semibold">${esc(state.staff.hospitalName)}</div><div class="my-3 border-t border-dashed border-slate-300"></div>
        <div class="text-slate-500 uppercase">Token</div><div class="text-4xl font-bold">${esc(item.code)}</div>
        <p class="mt-2 font-semibold">${esc(item.consultantName)}</p>
        <p class="mt-2 text-slate-600">${esc(item.patientName)} · ${esc(item.uhid)}</p><p>${esc(item.serviceDay)}</p>
      </div>
    </div><div class="flex justify-end gap-2 p-4">${btn('Close',{action:'close-dialog'})}${btn('Print',{action:'browser-print',icon:'printer',primary:true})}</div>`);
}

async function patientDetail(index) {
  const entry=state.searchOutcome?.items?.[index];
  if (!entry) return;
  const operator=state.staff;
  const startedAt=globalSearchSequence;
  try {
    const patient=await api('/patients/'+encodeURIComponent(entry.id));
    if (state.staff !== operator || startedAt !== globalSearchSequence) return;
    clearSearch();
    state.selectedPatient=patient;
    dialog(`<div class="p-5"><h2 id="dialog-title" class="text-lg font-semibold">${esc(patient.name)}</h2>
      <p class="mt-1 font-mono">${esc(patient.uhid)}</p><p class="mt-3">${esc(patient.mobile)} · ${esc(patient.sex)} · Age at registration ${esc(patient.ageAtRegistration)}</p>
      <div class="mt-5 flex flex-wrap justify-end gap-2">${btn('Close',{action:'close-dialog'})}
        ${btn('OP bill',{action:'search-billing',icon:'receipt'})}
        ${can('op.appointments.book') && can('op.appointments.view')
          ? btn('Book appointment',{action:'search-book',icon:'calendar-days',primary:true}) : ''}</div>
      </div>`);
  } catch (error) {
    if (state.staff === operator && startedAt===globalSearchSequence) { state.banner=safeMessage(error); render(); }
  }
}

root.addEventListener('submit',async event=>{
  event.preventDefault();
  const form=event.target;
  if (form.id==='center-search-form') { await centerManager.submit(form); return; }
  if (form.id==='register-form') { await submitRegistration(form); return; }
  if (form.id!=='sign-in-form' || state.signingIn) return;
  const body=Object.fromEntries(new FormData(form));
  state.signingIn=true;
  const submit=form.querySelector('button[type="submit"]');
  submit.disabled=true;
  submit.querySelector('span').textContent='Signing in…';
  const finishLoading=beginAuroraLoading(root,'Signing in…');
  try {
    useStaff(await api('/auth/sign-in',{body}));
    staffChannel.postMessage('changed');
    state.signInError=null;
    navigate(routeFromUrl());
  } catch(error) {
    state.signInError=safeMessage(error);
  } finally {
    finishLoading();
    state.signingIn=false;
    if (!state.staff) {
      render();
      document.querySelector('#zoe-login').value=body.login;
      document.querySelector('#zoe-password').focus();
    }
  }
});

root.addEventListener('input',event=>{
  const field=event.target;
  if (state.route==='accounts') accounts.fieldChanged(field,'input');
  if (field.id==='appointment-patient-lookup') scheduling.input(field);
  if (field.id==='gsearch') updateSearch(field.value);
  if (!field.closest('#register-form') || !field.name) return;
  state.form[field.name]=field.value;
  if (field.name==='mobile') updateMobileHint(field.value);
});
root.addEventListener('change',event=>{
  const field=event.target;
  if (state.route==='accounts') accounts.fieldChanged(field,'change');
  scheduling.change(field);
  if (field.id==='queue-doctor') {
    state.queueDoctor=field.value; state.queueLane=null; state.queueLaneError=null; state.queueNotice=null;
    render(); void loadQueueLane(); return;
  }
  if (!field.closest('#register-form')) return;
  if (field.name==='departmentId') {
    state.form.departmentId=field.value;
    state.form.consultantId=state.options.consultants.find(item=>item.departmentId===field.value)?.id ?? '';
    render();
  } else if (field.name==='consultantId') {
    state.form.consultantId=field.value;
    render();
  }
});

const actions = {
  'collapse':()=>{
    const before=root.querySelector('.zoe-sidebar')?.offsetWidth;
    state.collapsed=!state.collapsed;
    render();
    const sidebar=root.querySelector('.zoe-sidebar');
    if (before && sidebar && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      sidebar.animate([{width:before+'px'},{width:sidebar.offsetWidth+'px'}],{duration:180,easing:'ease-out'});
    }
  },
  'workbench-preview':button=>{
    if (state.route!=='workbench' || !state.staff) return;
    const markup=workbenchPreview(button.dataset.shortcut);
    if (markup) dialog(markup);
  },
  'new-registration':newRegistration,
  'open-queue':()=>openTokenQueue(),
  'registration-queue':()=>openTokenQueue(state.result?.consultant.id),
  'return-op':()=>navigate('op'),
  'op-tab':button=>{ state.tab=button.dataset.value; render(); hydrate(); },
  'review-appointments':()=>{
    if (!can('op.appointments.view')) return;
    state.tab='OP Appointments';
    navigate('op');
  },
  'dashboard-refresh':()=>{void loadDashboard();if(can('op.queue.view')) void loadQueue();},
  'print-token':()=>{
    const current=state.result;
    if (current) printToken({
      code:current.token.code,patientName:current.patient.name,uhid:current.patient.uhid,
      consultantName:current.consultant.name,serviceDay:current.token.day,
    });
  },
  'print-queue-token':button=>printToken((state.queueDoctor ? state.queueLane : state.queue)?.items.find(item=>item.id===button.dataset.tokenId)),
  'queue-refresh':()=>void loadQueueLane(),
  'queue-action':button=>void changeToken(button),
  'close-dialog':()=>modal.close(),
  'browser-print':()=>window.print(),
  'billing-handoff':()=>{
    state.handoff=state.result;
    state.handoffPayment=state.form.payment;
    navigate('op-billing');
  },
  'search-patient':button=>void patientDetail(Number(button.dataset.index)),
  'search-book':()=>{
    if (!can('op.appointments.book') || !can('op.appointments.view') || !state.selectedPatient ||
        !scheduling.selectPatient(state.selectedPatient)) return;
    state.tab='OP Appointments';
    navigate('op');
  },
  'search-billing':()=>{
    state.handoff={patient:state.selectedPatient};
    state.handoffPayment=null;
    navigate('op-billing');
  },
  'discard-retry':()=>{
    if (confirm('Verify the prior submission in patient search before starting a different one. Continue?')) {
      setRetry(null);
      state.canDiscardKey=false;
      state.formError=null;
      render();
    }
  },
  'sign-out':async ()=>{
    if (state.submitting || state.signingOut) return;
    state.signingOut=true;
    try {
      await api('/auth/sign-out',{method:'POST'});
      staffChannel.postMessage('changed');
      clearStaff();
    } catch(error) {
      if (state.staff) { state.banner=safeMessage(error); render(); }
    } finally { state.signingOut=false; }
  },
};

modal.addEventListener('submit',event=>{
  if (event.target.id!=='center-editor') return;
  event.preventDefault();
  void centerManager.submit(event.target);
});

document.addEventListener('click',event=>{
  if (state.route==='accounts'&&accounts.click(event)) return;
  const target = event.target.closest('[data-action]');
  if (target) {
    const action=target.dataset.action;
    if (action==='schedule-refresh' || action.startsWith('appt-')) void scheduling.handle(action,target);
    else if (action.startsWith('center-')) centerManager.handle(action,target);
    else actions[action]?.(target);
    return;
  }
  const link = event.target.closest('nav a[href^="#"]');
  if (link) { event.preventDefault(); clearSearch(); navigate(link.hash.slice(1)); return; }
  if (!event.target.closest('#global-search') && state.searchOutcome) clearSearch();
});
document.addEventListener('keydown',event=>{
  if (state.route==='accounts') accounts.keydown(event);
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase()==='k' && can('patient.search')) {
    event.preventDefault();
    document.querySelector('#gsearch')?.focus();
  }
  if (event.key==='Escape' && state.searchOutcome) clearSearch();
});
window.addEventListener('hashchange',()=>{ if (state.staff) navigate(routeFromUrl()); });
modal.addEventListener('close',()=>{ if (!modal.open) modal.replaceChildren(); });
window.addEventListener('his-session-invalid',()=>clearStaff('The staff session changed. Sign in again.'));
staffChannel.onmessage=event=>{
  if (state.staff && event.data==='changed') clearStaff('The staff session changed in another tab. Sign in again.');
};

const finishStartup=beginAuroraLoading(root);
try {
  useStaff(await api('/me'));
  navigate(routeFromUrl());
} catch (error) {
  if (error.status!==401) state.signInError=safeMessage(error);
  render();
} finally {finishStartup();}
