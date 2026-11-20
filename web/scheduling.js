import { api, newRetryKey, RequestError } from './http.js';
import { btn, cardHead, esc } from './ui.js';

function failure(error) {
  const unreachable=!(error instanceof RequestError) && ['TypeError','TimeoutError'].includes(error.name);
  return {error:true,text:unreachable ? 'The server could not be reached. Check your connection and retry.' : error.message};
}

export const appointmentTabs = ['OP Appointments','Doctor Availability'];

export function createScheduling({ render, can, scope, printToken, openTokenQueue, showAppointments }) {
  let state;
  let sequence=0;
  const reset=()=>{
    sequence++;
    state={ data:null, day:'', doctor:'', patient:null, term:'', matches:null, slot:null, key:null,
      notice:null, busy:false, checked:null };
  };
  reset();

  async function load(day=state.day) {
    const request=++sequence;
    const actor=scope();
    try {
      const data=await api('/op/schedule'+(day?'?day='+encodeURIComponent(day):''));
      if (actor!==scope() || request!==sequence) return;
      state.data=data;
      state.day=data.day;
      if (!data.consultants.some(x=>x.id===state.doctor)) state.doctor=data.consultants[0]?.id ?? '';
      if (!data.consultants.find(x=>x.id===state.doctor)?.slots.some(x=>x.id===state.slot && !x.booked)) {
        state.slot=null;
      }
    } catch(error) {
      if (actor!==scope() || request!==sequence) return;
      state.notice=failure(error);
    }
    render();
  }

  function filters() {
    const d=state.data;
    return `<div class="flex flex-wrap gap-3 rounded-xl border border-slate-200 bg-white p-4">
      <label class="min-w-40"><span class="label">Appointment date</span><input id="schedule-day" class="input" type="date" min="${esc(d.today)}" max="${esc(d.lastDay)}" value="${esc(d.day)}" ${state.busy?'disabled':''}></label>
      <div class="self-end">${btn('Refresh schedule',{action:'schedule-refresh',disabled:state.busy})}</div>
    </div>`;
  }

  function appointmentRow(row,d) {
    const action=(label,op)=>`<button type="button" class="btn" data-action="appt-${op}" data-id="${esc(row.id)}" ${state.busy?'disabled':''}>${esc(label)}</button>`;
    const booked=row.status==='Booked';
    return `<tr>${[row.time,row.patientName,row.uhid,row.consultantName,row.status].map(cell=>`<td class="table-cell">${esc(cell)}</td>`).join('')}
      <td class="table-cell"><div class="flex gap-2">${booked && can('op.appointments.cancel') ? action('Cancel appointment','cancel') : ''}
      ${can('op.appointments.check-in') && booked && d.day===d.today ? action('Check-in & issue token','check-in') : ''}
      ${can('op.appointments.check-in') && row.status==='Checked-in' ? action('View check-in','check-in') : ''}</div></td></tr>`;
  }

  function booking(d) {
    const canBook=can('op.appointments.book');
    const doctor=d.consultants.find(x=>x.id===state.doctor);
    const selection=doctor?.slots.find(x=>x.id===state.slot);
    const results=state.matches ? (state.matches.items.length ? `<ul class="divide-y divide-slate-100 rounded-lg border border-slate-200">
      ${state.matches.items.map(item=>`<li><button type="button" class="w-full px-3 py-2 text-left hover:bg-slate-50" data-action="appt-patient" data-id="${esc(item.id)}">${esc(item.name)} · ${esc(item.uhid)}</button></li>`).join('')}
      </ul>${state.matches.hasMore ? '<p class="text-slate-500">Refine your search for more matches.</p>' : ''}` : '<p class="listen">No patient matches.</p>') : '';
    return `<div class="grid gap-4 ${canBook?'lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]':''}">
      <section class="card">${cardHead('Consultant schedule','One booking per slot · local synthetic roster')}
        <div class="space-y-4 px-5 pb-5">
          <label><span class="label">Consultant</span><select id="schedule-doctor" aria-label="Consultant" class="input" ${state.busy?'disabled':''}>
            ${d.consultants.map(x=>`<option value="${esc(x.id)}" ${x.id===doctor?.id?'selected':''}>${esc(x.name)}</option>`).join('')}</select></label>
          <p class="listen">${esc(doctor?.availability ?? 'No consultant available')}</p>
          <div class="flex flex-wrap gap-2" aria-label="Appointment slots">
            ${(doctor?.slots ?? []).map(x=>`<button type="button" class="btn ${state.slot===x.id?'btn-primary':''}" data-action="appt-slot" data-id="${esc(x.id)}"
              aria-pressed="${state.slot===x.id}" ${x.booked || state.busy || !canBook?'disabled':''}>
              ${esc(x.time)} · ${x.booked?'Booked':'Available'}</button>`).join('')}
          </div>
        </div>
      </section>
      ${canBook?`<section class="card">${cardHead('Book appointment','Select an existing patient and slot')}
        <div class="space-y-3 px-5 pb-5">
          <label><span class="label">Patient lookup for appointment</span><input id="appointment-patient-lookup" class="input" type="search" maxlength="80" value="${esc(state.term)}" placeholder="Name, UHID or mobile" ${state.busy || !can('patient.search')?'disabled':''}></label>
          ${btn('Find patient',{action:'appt-search',disabled:state.busy || !can('patient.search')})}
          ${results}
          <p class="listen">${state.patient?esc(state.patient.name+' · '+state.patient.uhid):'Select a patient.'} ${selection?' · Slot '+esc(selection.time):''}</p>
          ${btn(state.busy?'Working…':'Book appointment',{action:'appt-book',primary:true,disabled:state.busy||!state.patient||!selection})}
        </div>
      </section>`:''}
    </div>`;
  }

  function view(tab) {
    if (!state.data) return `<p class="listen" role="status">${esc(state.notice?.text ?? 'Loading schedule…')}</p>
      ${state.notice ? btn('Retry schedule',{action:'schedule-refresh'}) : ''}`;
    const d=state.data;
    const notice=state.notice?`<p class="${state.notice.error?'alert':'listen'}" role="${state.notice.error?'alert':'status'}">${esc(state.notice.text)}</p>`:'';
    const availability=tab==='Doctor Availability';
    return `<div class="mt-5 space-y-4">${filters()}${notice}
      ${availability?`<section class="card">${cardHead('Doctor availability','Dated roster and temporary closures')}
        <div class="grid gap-3 px-5 pb-5 lg:grid-cols-3">${d.consultants.map(x=>`<div class="rounded-lg border border-slate-200 p-3">
          <strong>${esc(x.name)}</strong><p class="mt-1 text-slate-600">${esc(x.availability)} · ${x.slots.filter(s=>!s.booked).length} free</p>
          ${can('op.appointments.book') && x.availability==='Open' ? `<button type="button" class="btn mt-2" data-action="appt-view-slots" data-id="${esc(x.id)}"
            aria-label="View slots for ${esc(x.name)}">View slots</button>` : ''}</div>`).join('')}</div>
        <p class="px-5 pb-4 text-slate-500">Roster and leave are managed in Administration → OPD Scheduling Master.</p></section>`:
        `${booking(d)}
        ${state.checked?`<div class="card flex flex-wrap items-center justify-between gap-2 p-4"><span>${esc(state.checked.appointment.patientName)} · token ${esc(state.checked.code)}</span>
          <div class="flex flex-wrap gap-2">${can('op.queue.view') ? btn('View in token queue',{action:'appt-queue',icon:'list-ordered'}) : ''}
          ${btn('Print checked-in token',{action:'appt-print',icon:'printer'})}</div></div>`:''}
        <section class="card">${cardHead('Appointments on '+d.day,'Check-in is offered on the facility service date')}
          <div class="overflow-x-auto"><table class="w-full"><thead class="bg-slate-50"><tr>${['Time','Patient','UHID','Consultant','Status','Actions'].map(x=>`<th class="table-cell" scope="col">${x}</th>`).join('')}</tr></thead>
            <tbody>${d.appointments.map(row=>appointmentRow(row,d)).join('')||'<tr><td colspan="6" class="table-cell">No appointments on this date.</td></tr>'}</tbody></table></div>
        </section>`}
    </div>`;
  }

  function change(target) {
    if (target.id==='schedule-day' && target.value) {
      state.slot=null; state.key=null; state.checked=null; state.notice=null; state.data=null;
      state.day=target.value;
      render();
      void load();
    }
    if (target.id==='schedule-doctor') {
      state.doctor=target.value; state.slot=null; state.key=null;
      render();
    }
  }

  function input(field) {
    if (field.value===state.term) return;
    state.term=field.value;
    if (!state.patient && !state.matches) return;
    state.patient=null;
    state.matches=null;
    state.key=null;
    render();
  }

  function selectPatient(patient) {
    if (state.busy) return false;
    state.patient=patient;
    state.term=patient.uhid;
    state.matches=null;
    state.slot=null;
    state.key=null;
    state.notice=null;
    return true;
  }

  async function handle(action,button) {
    const actor=scope(), previous=state;
    if (action==='schedule-refresh') {
      state.notice=null;
      return load();
    }
    if (action==='appt-slot') {
      state.slot=state.slot===button.dataset.id ? null : button.dataset.id; state.key=null; render(); return;
    }
    if (action==='appt-view-slots') {
      state.doctor=button.dataset.id; state.slot=null; state.key=null; showAppointments(); return;
    }
    if (action==='appt-patient') {
      state.patient=state.matches?.items.find(x=>x.id===button.dataset.id);
      state.matches=null; state.key=null; render(); return;
    }
    if (action==='appt-print' && state.checked) {
      const {appointment,code}=state.checked;
      printToken({code,patientName:appointment.patientName,uhid:appointment.uhid,consultantName:appointment.consultantName,serviceDay:appointment.day});
      return;
    }
    if (action==='appt-queue' && state.checked) {
      openTokenQueue(state.checked.appointment.consultantId);
      return;
    }
    if (state.busy) return;
    state.busy=true;
    state.notice=null;
    if (action==='appt-search') {
      state.patient=null;
      state.matches=null;
      state.key=null;
    }
    render();
    try {
      if (action==='appt-search') {
        const term=state.term.trim();
        if(term.length<2) throw new Error('Enter at least two characters to find a patient.');
        const matches=await api('/patients/search',{body:{term}});
        if (actor===scope() && state===previous) state.matches=matches;
        return;
      }
      let result;
      if (action==='appt-book' && state.patient && state.slot) {
        state.key ??= newRetryKey();
        result=await api('/op/appointments',{body:{patientId:state.patient.id,slotId:state.slot},key:state.key});
        if (actor!==scope() || state!==previous) return;
        state.notice={text:result.appointment.patientName+' · '+result.appointment.time+' · '+result.appointment.status};
        state.slot=null; state.key=null;
      } else if (action==='appt-cancel' || action==='appt-check-in') {
        const op=action==='appt-cancel'?'cancel':'check-in';
        if (op==='cancel' && !confirm('Cancel this appointment and release its slot?')) return;
        result=await api('/op/appointments/'+encodeURIComponent(button.dataset.id)+'/'+op,{method:'POST'});
        if(actor!==scope() || state!==previous) return;
        if(op==='check-in') {
          state.checked=result;
          state.notice={text:'Checked in · token '+result.code};
        } else {
          state.notice={text:'Appointment cancelled · slot released.'};
        }
      }
      await load();
    } catch(error) {
      if (actor!==scope() || state!==previous) return;
      state.notice=failure(error);
      if (action==='appt-book' && error.status===409) { state.slot=null; state.key=null; }
      if (action!=='appt-search' && error.status===409) await load();
    } finally {
      if(actor===scope() && state===previous) { state.busy=false;render(); }
    }
  }
  return { reset,load,view,change,handle,input,selectPatient };
}
