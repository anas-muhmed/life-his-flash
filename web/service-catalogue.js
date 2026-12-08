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
  let filters={}, catalogue, choices, selected, loading=false, error='', serial=0, timer, workspace=false, dirty=false, saving=false, groupManager=false, groups=[], editingGroup=null, groupSearch='', matrix=null, historyGroup=null, historyPrevious=[], historyScheduled=[], hasMoreHistory=false, hasMoreScheduled=false;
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

  async function edit(row) {
    if(loading) return;
    loading=true;
    try {
      matrix=await api(servicePath+'/'+(row?.id??'new')+'/tariffs/matrix');
      selected=row;workspace=true;dirty=false;historyGroup=null;historyPrevious=[];historyScheduled=[];rerender();
    } catch(e) { alert('Could not load tariff configuration. '+e.message); }
    finally { loading=false; }
  }

  const controls='h-8 w-full min-w-0 rounded-lg border border-slate-200 bg-white px-2 text-[12.5px] text-slate-800';
  const textCell=(value,cls='')=>`<span class="block truncate ${cls}" tabindex="0" title="${esc(value)}">${esc(value)}</span>`;

  function heading() {
    if(groupManager) return `<header class="service-heading"><h1>Tariff Groups</h1></header>`;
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
    if(groupManager) return groupView();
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
          ${canWrite()?`<div class="category-filter-actions"><button class="btn" type="button" data-tariff-groups>Tariff groups</button><button class="service-add" type="button" data-service-add>${ic('plus','h-4 w-4')}Add service</button></div>`:''}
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
          <fieldset class="mb-3"><legend class="text-xs text-slate-600">Applicable Visit Type</legend>
            <div class="service-visit-options">${choices.visitTypes.filter(v=>v.active || row.visitTypeIds?.includes(v.id)).map(v=>`<label class="flex items-center gap-2 text-sm"><input type="checkbox" name="visitTypeIds" value="${esc(v.id)}" ${row.visitTypeIds?.includes(v.id)?'checked':''}> ${esc(v.name)}${v.active?'':' (inactive)'}</label>`).join('')}</div>
            <p class="mt-1 text-xs text-slate-500">Leave unselected when applicability is unspecified.</p>
          </fieldset>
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
          <div class="mt-4"><p class="mb-2 text-sm font-semibold">Facility / Branch · ${esc(matrix?.facility??'')}</p>
          ${matrix?.groups.length?`<label class="text-xs text-slate-600">Shared Effective From <input type="date" name="sharedEffective" min="${esc(matrix.today)}" value="${esc(matrix.today)}" class="${controls} mt-1" style="width:180px"></label>
            <div class="service-table-wrap mt-3"><table class="service-table"><thead><tr><th>Tariff group</th><th>Current</th><th>Proposed ₹</th><th>Effective From</th><th>Change</th><th>Scheduled</th><th>History</th></tr></thead><tbody>
            ${matrix.groups.map(g=>`<tr data-tariff-row="${esc(g.id)}"><td>${esc(g.name)}${g.available?'':' <small>· Unavailable</small>'}</td><td>${g.current?(g.current.active?money(g.current.amountMinor):'Inactive'):'Not configured'}</td>
              <td><input aria-label="${esc(g.name)} proposed price" name="tariffAmount" ${g.available?'':'disabled'} class="${controls}" inputmode="decimal" pattern="[0-9]{1,8}([.][0-9]{1,2})?" placeholder="Unchanged"></td>
              <td><input aria-label="${esc(g.name)} effective date" name="tariffDate" ${g.available?'':'disabled'} type="date" min="${esc(matrix.today)}" class="${controls}"></td>
              <td><select aria-label="${esc(g.name)} change" name="tariffAction" ${g.available?'':'disabled'} class="${controls}"><option value="price">Set price</option><option value="inactive">Set inactive</option></select></td>
              <td>${g.scheduled?g.scheduled+' scheduled':'—'}</td><td><button type="button" class="service-edit" data-tariff-history="${esc(g.id)}">History</button></td></tr>`).join('')}
            </tbody></table></div>`:`<p class="text-sm text-slate-600">No tariff groups are enabled for this facility.</p><button type="button" data-tariff-groups class="service-edit mt-2">Manage tariff groups</button>`}
          <div data-history-panel class="mt-3" aria-live="polite"></div></div>
        </section>
        <div class="sticky bottom-0 flex justify-end gap-2 border-t border-slate-100 bg-white px-2 py-3">
          <button type="button" data-service-cancel class="btn">Cancel</button><button class="service-add" type="submit">${row.id?'Save changes':'Create service'}</button>
        </div>
      </form></section>`;
  }

  async function loadTariffGroups() {
    const data=await api(servicePath+'/tariff-groups');
    groups=data.items; groupManager=true; editingGroup=null; rerender();
  }
  function groupView() {
    const row=editingGroup??{};
    const visible=groups;
    return `<section class="rounded-xl border border-slate-200 bg-white p-5" aria-label="Tariff group management">
      <button type="button" data-group-back class="mb-3 text-sm text-teal-700">← Back to Services &amp; Tariff Master</button>
      <form data-group-form class="service-config-grid service-config-four border-t border-slate-100 py-3">
        <label class="text-xs text-slate-600">Code *<input required name="code" maxlength="32" pattern="[A-Za-z0-9]+(-[A-Za-z0-9]+)*" value="${esc(row.code??'')}" class="${controls} mt-1"></label>
        <label class="text-xs text-slate-600">Name *<input required name="name" maxlength="100" value="${esc(row.name??'')}" class="${controls} mt-1"></label>
        <label class="text-xs text-slate-600">Sort order<input required type="number" name="sortOrder" min="0" max="2147483647" value="${row.sortOrder??0}" class="${controls} mt-1"></label>
        <label class="flex items-center gap-2 text-sm"><input type="checkbox" name="active" ${row.active!==false?'checked':''}> Active</label>
        <div><button type="submit" class="service-add">${row.id?'Save group':'Add group'}</button> ${row.id?'<button type="button" data-group-cancel class="btn">Cancel edit</button>':''}</div>
      </form>
      <label class="block max-w-sm text-xs text-slate-600">Search groups<input name="groupSearch" value="${esc(groupSearch)}" class="${controls} mt-1" placeholder="Search code or name"></label>
      <form data-availability-form class="mt-4"><p class="mb-2 text-sm font-semibold">Available at this facility</p>
        <div class="overflow-x-auto"><table class="service-table"><thead><tr><th>Available</th><th>Code</th><th>Group</th><th>Order</th><th>Status</th><th></th></tr></thead><tbody>
        ${visible.map(g=>`<tr ${((g.code+' '+g.name).toLowerCase().includes(groupSearch.toLowerCase()))?'':'hidden'}><td><input type="checkbox" name="groupIds" value="${esc(g.id)}" ${g.available&&g.active?'checked':''} ${g.active?'':'disabled'} aria-label="${esc(g.name)} available"></td><td>${esc(g.code)}</td><td>${esc(g.name)}</td><td>${g.sortOrder}</td><td>${g.active?'Active':'Inactive'}</td><td><button type="button" class="service-edit" data-group-edit="${esc(g.id)}">Edit</button></td></tr>`).join('')}
        </tbody></table></div><button class="service-add mt-3" type="submit">Save availability</button>
      </form>
    </section>`;
  }

  async function showTariffHistory(groupId,page='initial') {
    const panel=document.querySelector('[data-history-panel]');
    if(!panel) return;
    if(!selected) {panel.textContent='Save the service to view tariff history.';return;}
    if(page==='initial') {historyGroup=groupId;historyPrevious=[];historyScheduled=[];}
    const params=new URLSearchParams({groupId,businessDate:matrix.today});
    if(page==='previous'&&historyPrevious.length) params.set('before',historyPrevious.at(-1).effectiveFrom);
    if(page==='scheduled'&&historyScheduled.length) params.set('scheduledAfter',historyScheduled.at(-1).effectiveFrom);
    panel.textContent='Loading tariff history…';
    try {
      const data=await api(servicePath+'/'+selected.id+'/tariffs/history?'+params);
      if(historyGroup!==groupId||!workspace) return;
      if(page!=='scheduled') {historyPrevious.push(...data.previous);hasMoreHistory=data.hasMorePrevious;}
      if(page!=='previous') {historyScheduled.push(...data.scheduled);hasMoreScheduled=data.hasMoreScheduled;}
      const group=matrix.groups.find(g=>g.id===groupId);
      const item=(r,label)=>`<li>${esc(label)} · ${esc(r.effectiveFrom)} · ${r.active?money(r.amountMinor):'Inactive'}${r.createdUser?' · '+esc(r.createdUser):''}</li>`;
      panel.innerHTML=`<h3 class="text-sm font-semibold">${esc(group.name)} · Tariff History</h3><ul class="mt-2 space-y-1 text-sm text-slate-600">${data.current?item(data.current,'Current'):'<li>Current · Not configured</li>'}${historyScheduled.map(r=>item(r,'Scheduled')).join('')}${historyPrevious.map(r=>item(r,'Previous')).join('')}</ul>${hasMoreHistory?'<button type="button" data-history-older class="service-edit mt-2">Older revisions</button>':''}${hasMoreScheduled?'<button type="button" data-history-scheduled class="service-edit mt-2">More scheduled</button>':''}`;
    } catch(e) {panel.textContent='Could not load tariff history. '+e.message;}
  }

  function applyFilters(control,key) {
    clearTimeout(timer);
    filters={...filters,[key]:control.value,page:1};
    if(!control.value) delete filters[key];
    if(key==='q') timer=setTimeout(()=>void refresh(),230);
    else void refresh();
  }

  document.addEventListener('input',event=>{
    if(groupManager && event.target.name==='groupSearch') {
      groupSearch=event.target.value;
      document.querySelectorAll('[data-availability-form] tbody tr').forEach(row=>row.hidden=!row.textContent.toLowerCase().includes(groupSearch.toLowerCase()));
    }
    if(workspace && event.target.closest('[data-service-form]')) dirty=true;
    if(isOpen()&&event.target.id==='service-search') applyFilters(event.target,'q');
  });
  document.addEventListener('change',event=>{
    if(!isOpen()) return;
    const control=event.target;
    if(control.name==='tariffDate'||control.name==='sharedEffective') control.form.elements.sharedEffective?.setCustomValidity('');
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
    if(data.tariffGroups!==undefined) { if(workspace&&dirty&&!confirm('Discard unsaved changes?')) return;workspace=false;dirty=false; void loadTariffGroups().catch(e=>alert(e.message)); return; }
    if(data.tariffHistory) { void showTariffHistory(data.tariffHistory);return; }
    if(data.historyOlder!==undefined) { void showTariffHistory(historyGroup,'previous');return; }
    if(data.historyScheduled!==undefined) { void showTariffHistory(historyGroup,'scheduled');return; }
    if(data.groupBack!==undefined) { groupManager=false;groupSearch='';rerender();return; }
    if(data.groupCancel!==undefined) { editingGroup=null;rerender();return; }
    if(data.groupEdit) { editingGroup=groups.find(g=>g.id===data.groupEdit);rerender();return; }
    if(data.serviceCancel!==undefined) {
      if(dirty&&!confirm('Discard unsaved changes?')) return;
      workspace=false; dirty=false; rerender(); return;
    }
    if(data.serviceRetry!==undefined) void refresh();
    if(data.servicePage) void refresh({...filters,page:Number(data.servicePage)});
    if(!canWrite()||loading) return;
    if(data.serviceAdd!==undefined) void edit();
    if(data.serviceEdit) void edit(catalogue.items.find(row=>row.id===data.serviceEdit));
    if(data.serviceStatus) {
      const row=catalogue.items.find(row=>row.id===data.serviceStatus);
      void mutate(servicePath+'/'+row.id+'/status',{active:!row.active,revision:row.revision},refresh,'Service status saved');
    }
  });
  document.addEventListener('submit',event=>{
    const form=event.target;
    if(form.matches('[data-group-form]')) {
      event.preventDefault(); if(!isOpen()||!canWrite()||saving) return;
      const data=Object.fromEntries(new FormData(form));const body={code:data.code.toUpperCase(),name:data.name,sortOrder:Number(data.sortOrder),active:data.active==='on'};
      if(editingGroup) body.revision=editingGroup.revision;
      saving=true; form.querySelector('[type=submit]').disabled=true;
      void api(servicePath+'/tariff-groups'+(editingGroup?'/'+editingGroup.id:''),{body}).then(loadTariffGroups).catch(e=>{alert(e.message);form.querySelector('[type=submit]').disabled=false;}).finally(()=>saving=false);
      return;
    }
    if(form.matches('[data-availability-form]')) {
      event.preventDefault(); if(!isOpen()||!canWrite()||saving) return;
      const groupIds=new FormData(form).getAll('groupIds');saving=true; form.querySelector('[type=submit]').disabled=true;
      void api(servicePath+'/tariff-groups/availability',{body:{groupIds}}).then(loadTariffGroups).catch(e=>{alert(e.message);form.querySelector('[type=submit]').disabled=false;}).finally(()=>saving=false);
      return;
    }
    if(!form.matches('[data-service-form]')) return;
    event.preventDefault();
    if(!isOpen()||!canWrite()) return;
    const values=Object.fromEntries(new FormData(form));
    const body={
      code:values.code,name:values.name,classification:values.classification,departmentId:values.departmentId,
      centerId:values.centerId,groupId:values.groupId||null,standardMinor:minorUnits(values.standard),
      insuranceMinor:values.insurance?minorUnits(values.insurance):null,gstPercent:Number(values.gstPercent),active:values.active==='on',
      visitTypeIds:new FormData(form).getAll('visitTypeIds'),
      serviceCategory:values.serviceCategory||null,applicableGender:values.applicableGender||null,cptCode:values.cptCode||null,
      sortOrder:values.sortOrder===''?null:Number(values.sortOrder),autoProcessable:selected && selected.autoProcessable==null && !form.elements.autoProcessable.dataset.touched ? null : values.autoProcessable==='on',
      sendToPatient:selected && selected.sendToPatient==null && !form.elements.sendToPatient.dataset.touched ? null : values.sendToPatient==='on',
      isExternal:selected && selected.isExternal==null && !form.elements.isExternal.dataset.touched ? null : values.isExternal==='on',
    };
    body.tariffs=[];
    for(const row of form.querySelectorAll('[data-tariff-row]')) {
      if(row.querySelector('[name=tariffAction]').disabled) continue;
      const amount=row.querySelector('[name=tariffAmount]').value.trim();
      const action=row.querySelector('[name=tariffAction]').value;
      if(!amount&&action==='price') continue;
      const effectiveFrom=row.querySelector('[name=tariffDate]').value||values.sharedEffective;
      if(!effectiveFrom) {form.elements.sharedEffective.setCustomValidity('Choose an effective date.');form.elements.sharedEffective.reportValidity();return;}
      form.elements.sharedEffective.setCustomValidity('');
      const amountMinor=action==='inactive'?null:minorUnits(amount);
      const existing=matrix.groups.find(group=>group.id===row.dataset.tariffRow);
      if(existing.current && !existing.scheduled && existing.current.active===(action==='price') && existing.current.amountMinor===amountMinor) continue;
      body.tariffs.push({groupId:row.dataset.tariffRow,effectiveFrom,amountMinor,active:action==='price'});
    }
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
