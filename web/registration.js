import { btn, cardHead, esc, ic, inr, initials, table } from './ui.js';

export const categories = ['General','Senior citizen','Staff','Corporate','BPL / Scheme'];
export const modes = ['Walk-in','Appointment','Teleconsult','Emergency'];
export const paymentModes = ['Cash','UPI','Card','Pay later'];
const bloodGroups = ['Not recorded','A+','A-','B+','B-','AB+','AB-','O+','O-'];

export function blankForm(options) {
  const departmentId = options?.departments.find(d => d.id === 'D02')?.id ?? options?.departments[0]?.id ?? '';
  const consultantId = options?.consultants.find(d => d.departmentId === departmentId)?.id ?? '';
  return {
    firstName:'',lastName:'',mobile:'',age:'',birthDate:'',sex:'Female',address:'',
    category:'General',bloodGroup:'Not recorded',departmentId,consultantId,visitMode:'Walk-in',payment:'UPI',
  };
}

function input(form, name, placeholder, extra = '') {
  return `<input class="input" name="${name}" id="reg-${name}" value="${esc(form[name])}" placeholder="${esc(placeholder)}" ${extra}>`;
}

function field(label, name, element) {
  return `<div><label class="label" for="reg-${name}">${esc(label)}</label>${element}</div>`;
}

function controls(label, name, values, current) {
  return `<fieldset><legend class="label">${esc(label)}</legend><div class="flex flex-wrap gap-1.5">${values.map(value => `<label class="seg cursor-pointer"><input class="sr-only" type="radio" name="${name}" value="${esc(value)}" ${value===current ? 'checked' : ''}>${esc(value)}</label>`).join('')}</div></fieldset>`;
}

function select(name, values, current) {
  return `<select class="input" id="reg-${name}" name="${name}">${values.map(([id,label])=>`<option value="${esc(id)}" ${id===current?'selected':''}>${esc(label)}</option>`).join('')}</select>`;
}

export function estimate(options, consultantId) {
  const selected = options.consultants.find(doctor => doctor.id === consultantId);
  const consultation = selected?.newVisitMinor ?? options.services.find(service => service.id === 'S001')?.standardMinor ?? null;
  const fee = options.services.find(service => service.id === 'S041')?.standardMinor ?? null;
  return { consultation, fee, total: consultation == null ? null : consultation + (fee ?? 0) };
}

export function feeRows(quote) {
  const row = (text, amount, emphasis = '') => `<div class="flex items-center justify-between gap-2 py-1.5 ${emphasis}"><span>${esc(text)}</span><span class="font-semibold tabular-nums">${inr(amount)}</span></div>`;
  return `${row('Consultation Charge · New Visit',quote.consultation)}
    ${quote.fee == null ? '' : row('New Patient Registration Fee',quote.fee)}
    ${row('Estimated at counter',quote.total,'border-t border-dashed border-slate-200 font-semibold')}
    <p class="mt-1 text-[10.5px] text-slate-500">Synthetic fixture rates from Services &amp; Tariff Master.</p>`;
}

export function registrationView(state, allowed, canViewQueue) {
  if (!allowed) return '<p class="card mt-5 p-5">This role has read-only OP registration access.</p>';
  if (!state.options) return `<section class="card p-5" role="status">${esc(state.optionsError || 'Loading registration options…')}</section>`;
  if (state.result) return registrationResult(state, canViewQueue);
  const form = state.form;
  const doctors = state.options.consultants.filter(d => d.departmentId === form.departmentId);
  const quote = estimate(state.options, form.consultantId);
  return `<form id="register-form" class="mt-5 grid items-stretch gap-5 xl:grid-cols-[minmax(0,1fr)_400px]" novalidate>
    <section class="card">
      ${cardHead('Patient details','New patient · UHID is assigned on save','Step 1 of 2')}
      <div class="space-y-4 px-5 pb-5">
        <div class="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
          ${field('Mobile number *','mobile',`<div class="flex"><span class="grid h-9 place-items-center rounded-l-lg border border-r-0 border-slate-200 bg-slate-50 px-3 text-slate-500">+91</span>${input(form,'mobile','98xxx xxxxx','inputmode="tel" maxlength="16" required autocomplete="tel-national"').replace('class="input"','class="input rounded-l-none"')}</div>`)}
          <div>${btn('Link ABHA & auto-fill',{icon:'link',disabled:true})}<p class="mt-1 text-[10.5px] text-slate-500">Unavailable in Slice 1</p></div>
        </div>
        <div class="grid grid-cols-2 gap-3">
          ${field('First name *','firstName',input(form,'firstName','First name','maxlength="80" required autocomplete="given-name"'))}
          ${field('Last name','lastName',input(form,'lastName','Last name','maxlength="80" autocomplete="family-name"'))}
        </div>
        <div class="grid gap-3 sm:grid-cols-[110px_160px_1fr]">
          ${field('Age *','age',input(form,'age','Years','type="number" min="0" max="130" step="1" required'))}
          ${field('Date of birth','birthDate',input(form,'birthDate','DD/MM/YYYY','maxlength="10" inputmode="numeric"'))}
          ${controls('Sex','sex',['Female','Male','Other'],form.sex)}
        </div>
        ${field('Address','address',input(form,'address','House, area, city','maxlength="240"'))}
        <div class="grid gap-3 sm:grid-cols-[1fr_155px]">
          ${controls('Patient category','category',categories,form.category)}
          ${field('Blood group','bloodGroup',select('bloodGroup',bloodGroups.map(group => [group,group]),form.bloodGroup))}
        </div>
        <div id="mobile-hint" class="listen flex items-start gap-2" role="status">${ic('info')}<span>Mobile lookup is a duplicate hint. Verify patient identity before registering.</span></div>
      </div>
    </section>
    <section class="card">
      ${cardHead('Visit','Select the department and doctor','Step 2 of 2')}
      <div class="space-y-4 px-5 pb-5">
        ${field('Department','departmentId',select('departmentId',state.options.departments.map(d => [d.id,d.name]),form.departmentId))}
        <fieldset><legend class="label">Doctor</legend><div class="space-y-2">${doctors.map(d => `<label class="doctor cursor-pointer">
          <input class="sr-only" type="radio" id="reg-consultant-${esc(d.id)}" name="consultantId" value="${esc(d.id)}" ${d.id === form.consultantId ? 'checked' : ''}>
          <span class="grid size-9 shrink-0 place-items-center rounded-full bg-teal-100 text-[11px] font-bold text-teal-900">${esc(initials(d.name))}</span>
          <span class="min-w-0 flex-1"><strong class="block text-[12px]">${esc(d.name)}</strong><span class="text-[10.5px] text-slate-500">${esc(d.designation)}${d.room ? ' · Room ' + esc(d.room) : ''}</span></span>
          <span class="badge">Active</span>
        </label>`).join('') || '<p class="listen">No active consultant in this department.</p>'}</div></fieldset>
        ${controls('Visit type','visitMode',modes,form.visitMode)}
        <p class="text-[11px] text-slate-500">The visit label does not book an appointment or start a consultation.</p>
        <div class="rounded-lg border border-slate-200 p-3 text-[12px]">${feeRows(quote)}</div>
        ${controls('Payment mode for billing handoff','payment',paymentModes,form.payment)}
        ${state.pendingKey && !state.submitting ? '<p class="listen">A previous submit may have completed. To retry, enter the same details.</p>' : ''}
        ${state.formError ? `<p id="registration-error" class="alert" role="alert" tabindex="-1">${esc(state.formError)}</p>` : ''}
        <div class="[&_button]:min-h-11 [&_button]:w-full">${btn(state.submitting ? 'Registering…' : 'Register & generate token',{
          primary:true,submit:true,icon:'zap',disabled:state.submitting || !form.consultantId,
        })}</div>
        ${state.canDiscardKey ? `<div class="[&_button]:w-full">${btn('Start a different submission',{action:'discard-retry'})}</div>` : ''}
      </div>
    </section>
  </form>`;
}

function registrationResult(state, canViewQueue) {
  const {patient, token, consultant} = state.result;
  const stat = (name, value) => `<div class="rounded-lg bg-slate-50 px-3 py-2"><div class="text-[11px] text-slate-500">${esc(name)}</div><strong>${esc(value)}</strong></div>`;
  return `<div class="mt-5 grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
    <section class="card px-5 py-10 text-center">
      <div class="mx-auto grid size-12 place-items-center rounded-full bg-emerald-100 text-emerald-700">${ic('check')}</div>
      <h2 class="mt-4 text-xl font-semibold">Patient registered</h2>
      <div class="mt-1 text-slate-500">${esc(patient.name)} · ${esc(patient.ageAtRegistration)} ${esc(patient.sex)} · ${esc(patient.mobile)}</div>
      <div class="mx-auto mt-5 grid max-w-lg grid-cols-3 gap-2">${stat('UHID',patient.uhid)}${stat('Token',token.code)}${stat('Doctor',consultant.name)}</div>
      <div class="mt-6 flex flex-wrap justify-center gap-2">
        ${btn('Register another',{action:'new-registration',icon:'user-plus'})}
        ${canViewQueue ? btn('View in token queue',{action:'registration-queue',icon:'list-ordered'}) : ''}
        ${btn('Print token',{action:'print-token',icon:'printer'})}
        ${btn('Preview OP Billing',{action:'billing-handoff',icon:'receipt',primary:true})}
      </div>
    </section>
    <section class="card">${cardHead(consultant.name + ' · today’s queue','Latest registered tokens')}<div id="consultant-queue" class="px-5 pb-4">${state.consultantQueueError ? esc(state.consultantQueueError) : queueSide(state.consultantQueue,consultant.id,token.code)}</div></section>
  </div>`;
}

export function queueSide(queue, consultant, current) {
  if (!queue) return 'Loading queue…';
  const items = queue.items.filter(item => item.consultantId === consultant);
  if (!items.length) return '<p class="text-slate-500">No tokens shown for this consultant.</p>';
  return `<ul class="divide-y divide-slate-100">${items.map(row => `<li class="flex gap-3 py-2 ${row.code === current ? 'bg-teal-50' : ''}">
    <span class="font-mono">${esc(row.code)}</span><span class="flex-1">${esc(row.patientName)}</span><span class="badge">${esc(row.status)}</span>
    </li>`).join('')}</ul>${queue.hasMore ? '<p class="mt-2 text-slate-500">Showing recent tokens.</p>' : ''}`;
}

export function queueView(queue, timeZone, issue, manage) {
  const first=queue?.items.find(item=>item.status==='Waiting');
  const command=(label,action,row,disabled=false)=>`<button type="button" class="btn" data-action="queue-action"
    data-token-id="${esc(row.id)}" data-command="${action}" ${disabled || manage.busy?'disabled':''}>${label}</button>`;
  const called=queue?.items.some(item=>item.status==='Called');
  const toolbar=manage ? `<div class="flex flex-wrap items-end gap-3 px-5 pb-4">
    <label><span class="label">Consultant queue</span><select id="queue-doctor" aria-label="Consultant queue" class="input" ${manage.busy?'disabled':''}>
      <option value="">All consultants · summary</option>
      ${[...manage.doctors].map(([id,name])=>`<option value="${esc(id)}" ${id===manage.doctor?'selected':''}>${esc(name)}</option>`).join('')}
    </select></label>${btn('Refresh queue',{action:'queue-refresh',disabled:manage.busy})}
    ${manage.doctor && first ? command('Call next','Call next',first,called) : ''}
    </div>${manage.notice?`<p role="${manage.notice.error?'alert':'status'}" class="mx-5 mb-4 ${manage.notice.error?'alert':'listen'}">${esc(manage.notice.text)}</p>`:''}` : '';
  const time = new Intl.DateTimeFormat('en-IN',{timeZone,timeStyle:'short'});
  const tableView=queue ? table(['Token','Patient','UHID','Doctor','Issued','Status','Actions'],queue.items.map(item => [
    item.code,item.patientName,item.uhid,item.consultantName,time.format(new Date(item.issuedAt)),item.status,
  ]), index => {
    const row=queue.items[index];
    const operations=manage?.doctor ? (
      row.status==='Waiting' ? command('Call','Call',row,called)+command('Skip','Skip',row) :
        row.status==='Called' ? command('Done','Done',row) : ''
    ) : '';
    return `<div class="flex flex-wrap gap-1"><button type="button" class="btn" data-action="print-queue-token" data-token-id="${esc(row.id)}" aria-label="Token slip for ${esc(row.code)}">${ic('printer')} Token slip</button>${operations}</div>`;
  }) : '<p class="listen mx-5 mb-4" role="status">Loading today’s queue…</p>';
  return `<section class="card">
    ${cardHead('Today’s token queue',manage?.doctor ? 'Called token first · waiting tokens in queue order' : manage ? 'Most recent tokens first · select a consultant to manage tokens' : 'Most recent tokens first · view and print access')}
    ${toolbar}
    ${issue?`<p class="alert mx-5 mb-4" role="alert">${esc(issue)}</p>`:tableView}
    ${queue?.hasMore ? '<p class="p-4 text-slate-500">Showing up to 50 tokens.</p>' : ''}
  </section>`;
}
