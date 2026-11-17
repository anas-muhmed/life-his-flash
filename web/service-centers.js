import {api} from './http.js';
import {btn,cardHead,esc,pageHead,table} from './ui.js';

const path='/admin/service-centers';
const cards=[
  'Service Center Master','Department Master','Group Master','Services & Tariff Master',
  'Visit Type Master','Follow-up Duration Config','Employee Master','Role Master & Employee Role Map',
  'SOAP Master','OPD Scheduling Master',
];
const fields=[
  {name:'code',label:'Code',required:true,max:32,placeholder:'SC-XXX'},
  {name:'name',label:'Service center name',required:true,max:120,placeholder:'Main OPD Counter'},
  {name:'type',label:'Type',choices:['Billing counter','Diagnostic','Clinical','Pharmacy']},
  {name:'location',label:'Location',max:160,placeholder:'Floor, block'},
];
const fieldView=(field,value)=>`<label class="block">
  <span class="label">${esc(field.label)}${field.required?' *':''}</span>
  ${field.choices ? `<select class="input" aria-label="${esc(field.label)}" name="${field.name}">${field.choices.map(choice=>
    `<option ${value===choice?'selected':''}>${esc(choice)}</option>`).join('')}</select>` :
    `<input class="input" name="${field.name}" value="${esc(value)}" placeholder="${esc(field.placeholder)}"
      maxlength="${field.max}" ${field.required?'required':''}>`}
  </label>`;

export function createCenterManager({render,scope,can,dialog,modal,safeMessage}) {
  let state, request;
  function reset() {
    state={q:'', after:'', back:[], rows:undefined, notice:'', error:'', saving:false};
  }
  reset();

  async function load() {
    const current=state, actor=scope(), ticket=Symbol();
    request=ticket;
    const query=new URLSearchParams({q:current.q});
    if (current.after) query.set('after',current.after);
    try {
      const result=await api(path+'?'+query);
      if (current!==state || actor!==scope() || ticket!==request) return;
      current.rows=result;
      current.error='';
    } catch (error) {
      if (current!==state || actor!==scope() || ticket!==request) return;
      current.rows=undefined;
      current.error=safeMessage(error);
    }
    render();
  }

  function view() {
    const data=state.rows;
    const write=can('admin.service-centers.write');
    const controls=`<form id="center-search-form" class="flex flex-wrap gap-2 p-4">
      <input aria-label="Search service centers" class="input max-w-72" type="search" name="q" maxlength="120"
        placeholder="Search code, name or location" value="${esc(state.q)}">
      ${btn('Search',{submit:true})}
      ${write ? `<div class="ml-auto">${btn('Add service center',{action:'center-add',primary:true})}</div>` : ''}
      </form>`;
    const records=data ? table(['Code','Service center','Type','Location','Depts','Services','Status',...(write?['Actions']:[])],
      data.items.map(row=>[row.code,row.name,row.type,row.location,row.departments,row.services,row.active?'Active':'Inactive']),
      write?index=>{
        const row=data.items[index];
        return `<div class="flex gap-2">
          <button class="btn" type="button" data-action="center-edit" data-id="${esc(row.id)}">Edit</button>
          <button class="btn" type="button" data-action="center-status" data-id="${esc(row.id)}">${row.active?'Deactivate':'Activate'}</button>
        </div>`;
      }:undefined) : '<p class="p-4" role="status">Loading service centers…</p>';
    return pageHead('Administration','Master setup')+
      `<div class="grid grid-cols-2 gap-2 md:grid-cols-5" aria-label="Administration masters">${cards.map((label,index)=>
        `<button type="button" class="module-tab ${index?'opacity-50':'module-tab-active'}"
          ${index?'disabled':'aria-current="page"'}>${esc(label)}</button>`).join('')}</div>
      <section class="card mt-5">
      ${cardHead(cards[0],'Billing points and service locations',data?`${data.totals.enabled} active · ${data.totals.all-data.totals.enabled} inactive`:'')}
      ${controls}
      ${state.notice?`<p role="status" class="listen mx-4 mb-3">${esc(state.notice)}</p>`:''}
      ${state.error?`<p class="alert mx-4 mb-3" role="alert">${esc(state.error)}</p>`:records}
      ${data&&(state.back.length||data.next)?`<div class="flex gap-2 p-4">
        ${btn('Previous',{action:'center-prev',disabled:!state.back.length})}
        ${btn('Next',{action:'center-next',disabled:!data.next})}
        </div>`:''}</section>`;
  }

  function form(row,statusOnly=false) {
    state.record=row;
    const title=statusOnly?(row.active?'Deactivate service center':'Activate service center'):
      row?'Edit service center':'Add service center';
    dialog(`<form id="center-editor" class="p-5">
      <h2 id="dialog-title" class="text-lg font-semibold">${title}</h2>
      <div class="mt-4 space-y-3">${statusOnly?`<p>${esc(row.name)}</p>`:
        fields.map(field=>fieldView(field,row?.[field.name]??'')).join('')+
        (!row?'<label class="flex gap-2"><input name="active" type="checkbox" checked> Active</label>':'')}</div>
      <p id="center-error" class="mt-3 text-red-700" role="alert" hidden></p>
      <div class="mt-5 flex justify-end gap-2">${btn('Cancel',{action:'close-dialog'})}
        ${btn(statusOnly?title:row?'Save changes':'Create service center',{primary:true,submit:true})}</div>
      </form>`);
  }

  async function submit(element) {
    if (element.id==='center-search-form') {
      state.q=String(new FormData(element).get('q')??'');
      state.after=''; state.back=[]; state.notice='';
      await load();
      return;
    }
    if (element.id!=='center-editor' || state.saving || !can('admin.service-centers.write')) return;
    const current=state, actor=scope(), row=current.record;
    const formValues=new FormData(element);
    let url=path;
    let body=Object.fromEntries(formValues);
    if (current.statusOnly) {
      url+='/'+row.id+'/status';
      body={revision:row.revision,active:!row.active};
    } else if (row) {
      url+='/'+row.id+'/edit';
      body.revision=row.revision;
    } else body.active=formValues.has('active');
    const submitButton=element.querySelector('[type="submit"]');
    submitButton.disabled=true;
    current.saving=true;
    try {
      await api(url,{body});
      if (state!==current || actor!==scope()) return;
      if (element.isConnected) modal.close();
      current.notice='Service center saved.';
      current.after=''; current.back=[];
      await load();
    } catch (error) {
      if (state!==current || actor!==scope()) return;
      const message=safeMessage(error);
      if (element.isConnected) {
        const feedback=element.querySelector('#center-error');
        feedback.hidden=false; feedback.textContent=message;
      }
      if (error.code==='CENTER_CHANGED') await load();
    } finally {
      current.saving=false;
      submitButton.disabled=false;
    }
  }

  function handle(action,target) {
    if (action==='center-next' && state.rows?.next) {
      state.back.push(state.after); state.after=state.rows.next; void load();
    } else if (action==='center-prev' && state.back.length) {
      state.after=state.back.pop(); void load();
    } else if (!state.saving && can('admin.service-centers.write')) {
      const row=state.rows?.items.find(r=>r.id===target.dataset.id);
      state.statusOnly=action==='center-status';
      if (row || action==='center-add') form(row,state.statusOnly);
    }
  }
  return {reset,load,view,handle,submit};
}
