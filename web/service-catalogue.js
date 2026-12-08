import {categoryFilter} from './category-filter.js';

export const serviceMaster='Services & Tariff Master';
export const servicePath='/admin/services';

const classifications=[
  ['consultation','Consultation Services','Consultation'],
  ['lab','Lab Services','Lab'],
  ['surgery','Surgeries','Surgeries'],
  ['radiology','Radiology Services','Radiology'],
  ['general','General Services','General'],
  ['package','Package Services','Packages'],
];
const categoryNames=Object.fromEntries(classifications);
const rupees=new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',minimumFractionDigits:0,maximumFractionDigits:2});
const money=value=>value==null?'—':rupees.format(value/100);
function minorUnits(value) {
  const [whole,fraction='']=value.split('.');
  return Number(whole)*100+Number(fraction.padEnd(2,'0'));
}

export function installServiceCatalogue({api,esc,ic,btn,modalWrap,modalHead,openModal,rerender,mutate,MODALS,canWrite,isOpen}) {
  let filters={}, catalogue, choices, selected, loading=false, error='', serial=0, timer, workspace=false, dirty=false, saving=false;
  const option=(value,text,current)=>`<option value="${esc(value)}" ${value===current?'selected':''}>${esc(text)}</option>`;

  async function refresh(next=filters) {
    filters=next;
    const request=++serial;
    loading=true;
    if (isOpen()) document.querySelector('.service-catalogue')?.setAttribute('aria-busy','true');
    error='';
    try {
      const data=await api(servicePath+'?'+new URLSearchParams(filters));
      if(request!==serial) return;
      const last=Math.max(1,Math.ceil(data.total/data.pageSize));
      if(data.page>last) return refresh({...filters,page:last});
      catalogue=data;
    } catch {
      if(request===serial) {
        catalogue=null;
        error='Could not load the service catalogue. Try again.';
      }
    } finally {
      if(request===serial) {
        loading=false;
        if(isOpen()) {
          rerender();
          document.querySelector('[data-scroll=main]')?.scrollTo({top:0});
        }
      }
    }
  }
  async function open() {
    clearTimeout(timer);
    choices=await api(servicePath+'/options');
    catalogue=null;
    await refresh({});
  }

  function edit(row) {
    selected=row;
    workspace=true; dirty=false; rerender();
  }

  const controls='h-8 w-full min-w-0 rounded-lg border border-slate-200 bg-white px-2 text-[12.5px] text-slate-800';
  const textCell=(value,cls='')=>`<span class="block truncate ${cls}" tabindex="0" title="${esc(value)}">${esc(value)}</span>`;

  function heading() {
    if(workspace) return `<header class="service-heading"><h1>${selected?'Edit service':'Create service'}</h1></header>`;
    const counts=catalogue?[
      ['Total',catalogue.active+catalogue.inactive,''],
      ['Active',catalogue.active,'is-active'],
      ['Inactive',catalogue.inactive,'is-inactive'],
    ]:[];
    return `<header class="service-heading">
      <div class="service-heading-copy">
        <span class="service-heading-icon" aria-hidden="true">${ic('badge-indian-rupee','h-5 w-5')}</span>
        <div>
          <h1>${serviceMaster}</h1>
          <p>Manage service classifications, assignments and tariffs.</p>
        </div>
      </div>
      ${counts.length?`<dl class="service-summary" aria-label="Facility catalogue totals">
        ${counts.map(([label,count,tone])=>`<div class="${tone}"><dt>${label}</dt><dd>${count}</dd></div>`).join('')}
      </dl>`:''}
    </header>`;
  }

  function rowMarkup(row) {
    const status=`<span class="service-switch-track" aria-hidden="true"></span>${row.active?'Active':'Inactive'}`;
    const activeClass=row.active?'is-active':'';
    return `<tr data-service-row>
      <td>${textCell(row.code,'service-code')}</td>
      <td>${textCell(row.name,'service-name')}</td>
      <td>${textCell(categoryNames[row.classification]??'Unclassified',row.classification?'service-category':'service-category is-unclassified')}</td>
      <td>${textCell(row.departmentName??'Unassigned',row.departmentName?'service-department':'service-missing')}</td>
      <td>${textCell(row.centerName??'Unassigned',row.centerName?'service-center':'service-missing')}</td>
      <td class="service-money service-standard">${money(row.standardMinor)}</td>
      <td class="service-money">${money(row.insuranceMinor)}</td>
      <td class="service-money">${row.gstPercent==null?'—':row.gstPercent+'%'}</td>
      <td>${canWrite()?`<button type="button" role="switch" aria-label="${esc(row.name)} active" aria-checked="${row.active}" data-service-status="${esc(row.id)}" class="service-status ${activeClass}">${status}</button>`
        :`<span class="service-status service-status-readonly ${activeClass}">${status}</span>`}</td>
      <td class="service-actions">${canWrite()?`<button type="button" class="service-edit service-edit-icon" title="Edit service" aria-label="Edit ${esc(row.name)}" data-service-edit="${esc(row.id)}">${ic('pencil','h-3.5 w-3.5')}</button>`:''}</td>
    </tr>`;
  }

  function view() {
    if(workspace) return workspaceView();
    const data=catalogue??{items:[],page:1,pageSize:50,total:0};
    const selectedCategory=filters.classification??'';
    const categoryOptions=[['','All Services','All Services'],...classifications]
      .map(([value,label,short])=>({value,label,short}));
    const rows=data.items.map(rowMarkup).join('');
    return `<section class="service-catalogue" aria-label="Service catalogue" aria-busy="${loading}">
      <div class="service-filters">
        ${categoryFilter({label:'Service category',name:'service-category',
          selected:selectedCategory,options:categoryOptions,esc})}
        <div class="category-filter-toolbar service-toolbar">
          <div class="service-search">
            ${ic('search','h-4 w-4')}
            <input id="service-search" type="search" aria-label="Search services" placeholder="Search code or name…" maxlength="120" value="${esc(filters.q??'')}" class="service-control">
          </div>
          <select id="service-department-filter" aria-label="Filter by department" data-service-filter="departmentId" class="service-control">${option('','All departments',filters.departmentId??'')}${choices.departments.map(d=>option(d.id,d.name,filters.departmentId)).join('')}</select>
          <select id="service-status-filter" aria-label="Filter by status" data-service-filter="active" class="service-control">${[['','All statuses'],['true','Active'],['false','Inactive']].map(([id,label])=>option(id,label,filters.active??'')).join('')}</select>
          ${canWrite()?`<div class="category-filter-actions"><button class="service-add" type="button" data-service-add>${ic('plus','h-4 w-4')}Add service</button></div>`:''}
        </div>
      </div>
      ${error?`<div class="p-4 text-sm text-rose-700" role="alert">${error} <button type="button" class="underline" data-service-retry>Retry</button></div>`:''}
      <div class="service-table-wrap" role="region" aria-label="Catalogue results" tabindex="0">
        <table class="service-table">
          <colgroup><col class="service-col-code"><col class="service-col-name"><col class="service-col-category"><col class="service-col-location"><col class="service-col-location"><col class="service-col-rate"><col class="service-col-rate"><col class="service-col-gst"><col class="service-col-status"><col class="service-col-action"></colgroup>
          <thead><tr>
            <th scope="col">Code</th><th scope="col">Service</th><th scope="col">Classification</th>
            <th scope="col">Department</th><th scope="col">Service center</th>
            <th scope="col" class="service-money">Standard</th><th scope="col" class="service-money" title="Insurance / corporate tariff">Ins / Corp</th>
            <th scope="col" class="service-money">GST</th><th scope="col">Status</th><th scope="col" class="service-actions"><span class="sr-only">Actions</span></th>
          </tr></thead>
          <tbody>${rows||`<tr><td colspan="10" class="service-empty">${loading?'Loading services…':error?'Catalogue unavailable':'No services match these filters.'}</td></tr>`}</tbody>
        </table>
      </div>
      <footer class="service-footer">
        <span role="status">${data.total?`${(data.page-1)*data.pageSize+1}–${(data.page-1)*data.pageSize+data.items.length} of ${data.total} services`:'0 results'}</span>
        <span class="service-pending">Bulk revision &amp; employee-wise tariffs pending</span>
        ${data.total>data.pageSize?`<button type="button" class="service-edit" data-service-page="${data.page-1}" ${data.page===1?'disabled':''}>Previous</button><button type="button" class="service-edit" data-service-page="${data.page+1}" ${data.page*data.pageSize>=data.total?'disabled':''}>Next</button>`:''}
      </footer>
    </section>`;
  }

  function workspaceView(){
    const row=selected??{};
    const field=(label,control)=>`<label class="block min-w-0 text-xs text-slate-600">${label}${control}</label>`;
    const input=(label,name,value,attrs='')=>field(label,`<input name="${name}" class="${controls} mt-1" value="${esc(value??'')}" ${attrs}>`);
    const select=(label,name,entries,value,placeholder,required=false)=>field(label,`<select name="${name}" class="${controls} mt-1" ${required?'required':''}>
      ${option('',placeholder,value??'')}${entries.map(([id,text])=>option(id,text,value)).join('')}</select>`);
    const referenceOptions=(items,selectedId)=>items.filter(item=>item.active||item.id===selectedId)
      .map(item=>[item.id,item.name+(item.active?'':' (inactive)')]);
    const rawAmount=value=>value==null?'':(value/100).toFixed(2);
    const amountAttrs='inputmode="decimal" pattern="[0-9]{1,8}([.][0-9]{1,2})?" title="Enter rupees with up to two decimal places"';
    return `<section class="rounded-xl border border-slate-200 bg-white p-5" aria-label="Service configuration">
      <button type="button" data-service-cancel class="mb-3 text-sm text-teal-700">← Back to Services &amp; Tariff Master</button>
      <form data-service-form>
        <section class="border-t border-slate-100 py-3">
          <h2 class="mb-3 text-sm font-semibold text-slate-800">Service Details</h2>
          <div class="service-config-grid service-config-four">
            ${input('Service code *','code',row.code,'required maxlength="32" autocomplete="off" data-autofocus')}
            <div class="service-config-wide">${input('Service name *','name',row.name,'required maxlength="120"')}</div>
            ${select('Service classification *','classification',classifications,row.classification,'Select classification…',true)}
            ${select('Service Category','serviceCategory',[['profile','Profile'],['single','Single Service']],row.serviceCategory,'Unspecified')}
            ${input('CPT Code','cptCode',row.cptCode,'maxlength="64"')}
            ${input('Sort Order','sortOrder',row.sortOrder,'type="number" min="0" max="2147483647" step="1"')}
          </div>
        </section>
        <section class="border-t border-slate-100 py-3">
          <h2 class="mb-3 text-sm font-semibold text-slate-800">Applicability &amp; Processing</h2>
          <div class="service-config-grid service-config-four">
            ${select('Applicable Gender','applicableGender',[['Female','Female'],['Male','Male'],['Other','Other']],row.applicableGender,'Unspecified')}
            ${[['autoProcessable','Auto Processable'],['sendToPatient','Send to Patient'],['isExternal','Is External']].map(([name,label])=>`<label class="flex min-h-8 items-center gap-2 text-sm"><input type="checkbox" name="${name}" ${row[name]===true?'checked':''}> ${label}</label>`).join('')}
            <label class="flex min-h-8 items-center gap-2 text-sm"><input type="checkbox" name="active" ${row.active!==false?'checked':''}> Active</label>
          </div>
        </section>
        <section class="border-t border-slate-100 py-3">
          <h2 class="mb-3 text-sm font-semibold text-slate-800">Location &amp; Accounting</h2>
          <div class="service-config-grid service-config-three">
            ${select('Department *','departmentId',referenceOptions(choices.departments,row.departmentId),row.departmentId,'Select department…',true)}
            ${select('Service center *','centerId',referenceOptions(choices.centers,row.centerId),row.centerId,'Select service center…',true)}
            ${select('Accounting Service Group','groupId',referenceOptions(choices.groups,row.groupId),row.groupId,'Unlinked')}
          </div>
        </section>
        <section class="border-t border-slate-100 py-3">
          <h2 class="mb-3 text-sm font-semibold text-slate-800">Tariff Configuration</h2>
          <div class="service-config-grid service-config-three">
            ${input('Standard tariff (₹) *','standard',rawAmount(row.standardMinor),amountAttrs+' required')}
            ${input('Insurance / corporate tariff (₹)','insurance',rawAmount(row.insuranceMinor),amountAttrs)}
            ${select('GST % *','gstPercent',[0,5,12,18].map(n=>[String(n),n+'%']),row.gstPercent==null?undefined:String(row.gstPercent),'Select GST…',true)}
          </div>
        </section>
        <div class="sticky bottom-0 flex justify-end gap-2 border-t border-slate-100 bg-white px-2 py-3">
          <button type="button" data-service-cancel class="btn">Cancel</button><button class="service-add" type="submit">${row.id?'Save changes':'Create service'}</button>
        </div>
      </form></section>`;
  }

  function applyFilters(control,key) {
    clearTimeout(timer);
    filters={...filters,[key]:control.value,page:1};
    if(!control.value) delete filters[key];
    if(key==='q') timer=setTimeout(()=>void refresh(),230);
    else void refresh();
  }

  document.addEventListener('input',event=>{
    if(workspace && event.target.closest('[data-service-form]')) dirty=true;
    if(isOpen()&&event.target.id==='service-search') applyFilters(event.target,'q');
  });
  document.addEventListener('change',event=>{
    if(!isOpen()) return;
    const control=event.target;
    if(workspace && control.closest('[data-service-form]')) { dirty=true; control.dataset.touched='true'; }
    if(control.dataset.serviceFilter) applyFilters(control,control.dataset.serviceFilter);
    if(control.name==='departmentId'&&control.closest('[data-service-form]')) {
      const center=choices.departments.find(d=>d.id===control.value)?.centerId;
      const centerSelect=control.form.elements.centerId;
      if(center&&choices.centers.some(c=>c.id===center&&c.active)) centerSelect.value=center;
    }
  });
  document.addEventListener('click',event=>{
    if(!isOpen()) return;
    const target=event.target.closest('button');
    if(!target) return;
    if(target.name==='service-category') applyFilters(target,'classification');
    const data=target.dataset;
    if(data.serviceCancel!==undefined) {
      if(dirty&&!confirm('Discard unsaved changes?')) return;
      workspace=false; dirty=false; rerender(); return;
    }
    if(data.serviceRetry!==undefined) void refresh();
    if(data.servicePage) void refresh({...filters,page:Number(data.servicePage)});
    if(!canWrite()||loading) return;
    if(data.serviceAdd!==undefined) edit();
    if(data.serviceEdit) edit(catalogue.items.find(row=>row.id===data.serviceEdit));
    if(data.serviceStatus) {
      const row=catalogue.items.find(row=>row.id===data.serviceStatus);
      void mutate(servicePath+'/'+row.id+'/status',{active:!row.active,revision:row.revision},refresh,'Service status saved');
    }
  });
  document.addEventListener('submit',event=>{
    const form=event.target;
    if(!form.matches('[data-service-form]')) return;
    event.preventDefault();
    if(!isOpen()||!canWrite()) return;
    const values=Object.fromEntries(new FormData(form));
    const body={
      code:values.code,name:values.name,classification:values.classification,departmentId:values.departmentId,
      centerId:values.centerId,groupId:values.groupId||null,standardMinor:minorUnits(values.standard),
      insuranceMinor:values.insurance?minorUnits(values.insurance):null,gstPercent:Number(values.gstPercent),active:values.active==='on',
      serviceCategory:values.serviceCategory||null,applicableGender:values.applicableGender||null,cptCode:values.cptCode||null,
      sortOrder:values.sortOrder===''?null:Number(values.sortOrder),autoProcessable:selected && selected.autoProcessable==null && !form.elements.autoProcessable.dataset.touched ? null : values.autoProcessable==='on',
      sendToPatient:selected && selected.sendToPatient==null && !form.elements.sendToPatient.dataset.touched ? null : values.sendToPatient==='on',
      isExternal:selected && selected.isExternal==null && !form.elements.isExternal.dataset.touched ? null : values.isExternal==='on',
    };
    if(selected) body.revision=selected.revision;
    if(saving) return;
    saving=true;
    const button=form.querySelector('[type=submit]'); button.disabled=true; button.textContent='Saving…';
    void api(selected?servicePath+'/'+selected.id+'/edit':servicePath,{body}).then(async()=>{
      workspace=false;dirty=false;await refresh();
    }).catch(error=>{button.disabled=false;button.textContent=selected?'Save changes':'Create service';
      let alert=form.querySelector('[data-service-error]');
      if(!alert){alert=document.createElement('p');alert.dataset.serviceError='';alert.setAttribute('role','alert');alert.className='text-sm text-red-700 px-6';form.prepend(alert);}
      alert.textContent=error.message||'Could not save service.';
    }).finally(()=>{saving=false;});
  });
  window.addEventListener('beforeunload',event=>{if(workspace&&dirty){event.preventDefault();event.returnValue='';}});
  document.addEventListener('click',event=>{
    if(!workspace||!dirty) return;
    const nav=event.target.closest('a[href], [data-act="admHome"], [data-act="set"], [data-act="go"]');
    if(nav&&!nav.closest('[data-service-form]')&&!confirm('Discard unsaved changes?')) {event.preventDefault();event.stopImmediatePropagation();}
    else if(nav) {workspace=false;dirty=false;}
  },true);
  return {open,view,heading};
}
