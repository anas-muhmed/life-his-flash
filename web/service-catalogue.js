import {categoryFilter} from './category-filter.js';

export const serviceMaster='Services & Tariff Master';
export const tariffGroupMaster='Tariff Group Master';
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
  let filters={}, catalogue, choices, selected, loading=false, error='', serial=0, timer, workspace=false, dirty=false, saving=false, groupManager=false, groups=[], editingGroup=null, groupSearch='', historyGroup=null, historyPrevious=[], historyScheduled=[], hasMoreHistory=false, hasMoreScheduled=false;
  let home, facilities=[], facilityId, catalogueFacility, identity, shared, canExtend, branchLoading, workspaceError='';
  const drafts=new Map();
  function scopedQuery(id,params={}) {
    const query=new URLSearchParams({...params,...(id===home?.facilityId?{}:{facilityId:id})});
    return query.size?'?'+query:'';
  }
  const facilityLabel=f=>f.name+' · '+f.facilityId;
  const catalogueCanWrite=()=>facilities.find(f=>f.facilityId===catalogueFacility)?.canEdit;
  const draftStatus=()=>{
    const names=facilities.filter(f=>drafts.get(f.facilityId)?.changed).map(f=>f.name);
    return names.length?'Pending changes · '+names.join(', '):'';
  };
  const rawAmount=value=>value==null?'':(value/100).toFixed(2);
  const dateLabel=iso=>iso.split('-').reverse().join('/');
  const option=(value,text,current)=>`<option value="${esc(value)}" ${value===current?'selected':''}>${esc(text)}</option>`;

  async function refresh(next=filters) {
    filters=next;
    const request=++serial;
    loading=true;
    if (isOpen()) document.querySelector('.service-catalogue')?.setAttribute('aria-busy','true');
    error='';
    try {
      const data=await api(servicePath+scopedQuery(catalogueFacility,filters));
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
    workspace=false; groupManager=false; dirty=false;
    clearTimeout(timer);
    const access=await api(servicePath+'/facilities');
    home={facilityId:access.homeFacilityId,name:access.homeFacilityName,canEdit:canWrite()};
    const localGrant=access.items.find(item=>item.facilityId===home.facilityId);
    home.explicitEdit=localGrant?.canEdit===true;
    home.explicitView=!!localGrant;
    facilities=[home,...access.items.filter(f=>f.facilityId!==home.facilityId).map(f=>({...f,explicitEdit:f.canEdit,explicitView:true}))];
    canExtend=access.canEditShared;
    catalogueFacility=home.facilityId;
    choices=await api(servicePath+'/options');
    catalogue=null;
    await refresh({});
  }

  async function loadFacility(id,initial=false) {
    facilityId=id;
    historyGroup=null;
    if(drafts.get(id)?.options) {rerender();return;}
    branchLoading=true;
    if(!initial) rerender();
    try {
      const link=identity?.links.find(item=>item.facilityId===id);
      const local=id===catalogueFacility?selected:null;
      const row=local??(link?(await api(servicePath+scopedQuery(id,{id:link.serviceId}))).items[0]:null);
      const [options,tariffMatrix]=await Promise.all([
        api(servicePath+'/options'+scopedQuery(id)),
        api(servicePath+'/'+(row?.id??'new')+'/tariffs/matrix'+scopedQuery(id)),
      ]);
      const values={...row,standard:rawAmount(row?.standardMinor),insurance:rawAmount(row?.insuranceMinor),
        gstPercent:row?.gstPercent==null?'':String(row.gstPercent),active:row?.active??(!selected&&initial),
        visitTypeIds:row?.visitTypeIds??[],sharedEffective:tariffMatrix.today,tariffs:{}};
      drafts.set(id,{row,options,matrix:tariffMatrix,values,configured:!!row||(!selected&&initial),changed:false});
    } catch (error) {
      drafts.set(id,{loadError:error.message});
    } finally {branchLoading=false;rerender();}
  }

  async function edit(row) {
    if(loading||saving) return;
    clearTimeout(timer);
    loading=true;
    try {
      const access=facilities.find(f=>f.facilityId===catalogueFacility);
      identity=row?.logicalServiceId&&access.explicitView?await api(servicePath+'/identities/'+row.logicalServiceId):null;
      selected=row;shared={name:row?.name??'',classification:row?.classification??''};drafts.clear();
      workspace=true;dirty=false;workspaceError='';
      await loadFacility(catalogueFacility,true);
      document.querySelector('[data-scroll=main]')?.scrollTo({top:0});
      document.querySelector('[data-service-form] [name=name]')?.focus({preventScroll:true});
    } catch(e) {alert('Could not open service configuration. '+e.message);}
    finally {loading=false;}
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
      <td>${catalogueCanWrite()?`<button type="button" role="switch" aria-label="${esc(row.name)} active" aria-checked="${row.active}" data-service-status="${esc(row.id)}" class="service-status ${activeClass}">${status}</button>`
        :`<span class="service-status service-status-readonly ${activeClass}">${status}</span>`}</td>
      <td class="service-actions">${catalogueCanWrite()?`<button type="button" class="service-edit service-edit-icon" title="Edit service" aria-label="Edit ${esc(row.name)}" data-service-edit="${esc(row.id)}">${ic('pencil','h-3.5 w-3.5')}</button>`:''}</td>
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
          ${facilities.length>1?`<select aria-label="Catalogue facility" name="catalogueFacility" class="service-control">${facilities.map(f=>option(f.facilityId,facilityLabel(f),catalogueFacility)).join('')}</select>`:''}
          <select id="service-department-filter" aria-label="Filter by department" data-service-filter="departmentId" class="service-control">${option('','All departments',filters.departmentId??'')}${choices.departments.map(d=>option(d.id,d.name,filters.departmentId)).join('')}</select>
          <select id="service-status-filter" aria-label="Filter by status" data-service-filter="active" class="service-control">${[['','All statuses'],['true','Active'],['false','Inactive']].map(([id,label])=>option(id,label,filters.active??'')).join('')}</select>
          ${catalogueCanWrite()?`<div class="category-filter-actions"><button class="service-secondary" type="button" data-bulk-tariff-demo>${ic('percent','h-4 w-4')}Bulk tariff revision</button><button class="service-add" type="button" data-service-add>${ic('plus','h-4 w-4')}Add service</button></div>`:''}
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
    const draft=drafts.get(facilityId);
    const selectedFacility=facilities.find(f=>f.facilityId===facilityId);
    const row=draft?.values??{};
    const options=draft?.options;
    const enabled=draft?.configured;
    const localEdit=selectedFacility.canEdit&&enabled;
    const shareEdit=selected?.logicalServiceId?identity?.canEditShared: true;
    const field=(label,control,cls='')=>`<label class="service-field ${cls}">${label}${control}</label>`;
    const input=(label,name,value,attrs='',cls='')=>field(label,`<input name="${name}" class="${controls}" value="${esc(value??'')}" ${attrs}>`,cls);
    const select=(label,name,entries,value,placeholder,required=false,locked=false)=>field(label,`<select name="${name}" class="${controls}" ${required?'required':''} ${locked?'disabled':''}>
      ${option('',placeholder,value??'')}${entries.map(([id,text])=>option(id,text,value)).join('')}</select>`);
    const activeOptions=(items,id)=>items.filter(item=>item.active||item.id===id).map(item=>[item.id,item.name+(item.active?'':' (inactive)')]);
    const amountAttrs='inputmode="decimal" pattern="[0-9]{1,8}([.][0-9]{1,2})?" title="Enter rupees with up to two decimal places"';
    const affordance=draft?.row?'Configured':enabled?'New configuration':'Not configured';
    const scoped=enabled&&options;
    const related=facilities.map(f=>{
      const item=drafts.get(f.facilityId);
      return option(f.facilityId,facilityLabel(f)+(item?.changed?' · Unsaved':''),facilityId);
    }).join('');
    return `<section class="service-workspace" aria-label="Service configuration">
      <form data-service-form novalidate>
        <p class="service-form-error" data-service-error role="alert" ${workspaceError?'':'hidden'}>${esc(workspaceError)}</p>
        <section class="service-work-section">
          <h2>Service identity</h2>
          <div class="service-identity-fields">
            ${input('Service name *','name',shared.name,`required maxlength="120" ${shareEdit?'':'readonly'}`)}
            ${select('Service classification *','classification',classifications,shared.classification,'Select classification…',true,!shareEdit)}
          </div>
          ${!shareEdit?'<p class="service-hint">Shared fields require edit access to all linked facilities.</p>':''}
        </section>
        <section class="service-branch-bar" aria-label="Branch configuration">
          <div><h2>Branch configuration</h2><p class="service-hint">${esc(affordance)}${draft?.changed?' · Unsaved changes':''}</p></div>
          ${facilities.length>1?field('Facility',`<select name="workspaceFacility" class="${controls}" ${branchLoading?'disabled':''}>${related}</select>`):`<strong>${esc(selectedFacility.name)}</strong>`}
        </section>
        ${branchLoading?'<p class="service-work-section" role="status">Loading facility configuration…</p>':
          !scoped?`<div class="service-work-section service-no-config"><p>${esc(draft?.loadError??'This service has no configuration at this facility.')}</p>
            ${draft?.loadError?'<button type="button" class="service-secondary" data-retry-facility>Retry</button>':
              selectedFacility.explicitEdit&&canExtend&&(!selected||identity?.canEditShared||(!selected.logicalServiceId&&facilities.find(f=>f.facilityId===catalogueFacility)?.explicitEdit))?'<button type="button" class="service-secondary" data-configure-facility>Configure this facility</button>':''}</div>`:`
        <fieldset class="service-facility-fields" ${localEdit?'':'disabled'}>
          <section class="service-work-section">
            <h2>Location &amp; accounting</h2>
            <div class="service-config-grid">
              ${input('Service code *','code',row.code,'required maxlength="32" autocomplete="off"')}
              ${select('Department *','departmentId',activeOptions(options.departments,row.departmentId),row.departmentId,'Select department…',true)}
              ${select('Service center *','centerId',activeOptions(options.centers,row.centerId),row.centerId,'Select service center…',true)}
              ${select('Accounting Service Group','groupId',activeOptions(options.groups,row.groupId),row.groupId,'Unlinked')}
            </div>
            <label class="service-check"><input type="checkbox" name="active" ${row.active?'checked':''}> Available at this facility</label>
          </section>
          <section class="service-work-section">
            <h2>Applicability &amp; processing</h2>
            <div class="service-config-grid">
              ${select('Service Category','serviceCategory',[['profile','Profile'],['single','Single Service']],row.serviceCategory,'Unspecified')}
              ${input('CPT Code','cptCode',row.cptCode,'maxlength="64"')}
              ${select('Applicable Gender','applicableGender',[['Female','Female'],['Male','Male'],['Other','Other']],row.applicableGender,'Unspecified')}
              ${input('Sort Order','sortOrder',row.sortOrder,'type="number" min="0" max="2147483647" step="1"')}
            </div>
            <div class="service-applicability"><fieldset><legend>Applicable Visit Type</legend>
              <div class="service-check-list">${options.visitTypes.filter(v=>v.active||row.visitTypeIds.includes(v.id)).map(v=>`<label><input type="checkbox" name="visitTypeIds" value="${esc(v.id)}" ${row.visitTypeIds.includes(v.id)?'checked':''}> ${esc(v.name)}${v.active?'':' (inactive)'}</label>`).join('')}</div>
            </fieldset>
            <fieldset><legend>Processing</legend><div class="service-check-list">${[['autoProcessable','Auto Processable'],['sendToPatient','Send to Patient'],['isExternal','Is External']].map(([key,label])=>`<label><input type="checkbox" name="${key}" ${row[key]===true?'checked':''}> ${label}</label>`).join('')}</div></fieldset></div>
          </section>
          <section class="service-work-section">
            <h2>Current billing configuration</h2>
            <div class="service-config-grid service-config-three">
              ${input('Standard tariff (₹) *','standard',row.standard,amountAttrs+' required')}
              ${input('Insurance / corporate tariff (₹)','insurance',row.insurance,amountAttrs)}
              ${select('GST % *','gstPercent',[0,5,12,18].map(n=>[String(n),n+'%']),row.gstPercent,'Select GST…',true)}
            </div>
          </section>
        </fieldset>
        <section class="service-work-section">
          <div class="service-tariff-head"><div><h2>Effective-dated tariff revisions</h2><p class="service-hint">Billing uses the rates above. These revisions are maintained separately.</p></div>
          ${draft.matrix.groups.some(g=>g.available)&&localEdit?field('Default effective date',`<input type="date" name="sharedEffective" min="${esc(draft.matrix.today)}" value="${esc(row.sharedEffective)}" class="${controls}">`):''}</div>
          ${draft.matrix.groups.some(g=>g.available)?`<p class="service-hint tariff-date-help">Leave the row date blank to use the default. A date entered on a row overrides it.</p>
          <div class="service-table-wrap tariff-scroll" role="region" aria-label="Tariff rates" tabindex="0"><table class="service-table tariff-matrix"><thead><tr><th>Tariff group</th><th>Current rate</th><th>Proposed ₹</th><th>Date override</th><th>Revision action</th><th>Scheduled</th><th>History</th></tr></thead><tbody>
          ${draft.matrix.groups.filter(g=>g.available).map(g=>{
            const r=row.tariffs[g.id]??{};
            const disabled=localEdit?'':'disabled';
            return `<tr data-tariff-row="${esc(g.id)}"><th scope="row">${esc(g.name)}</th>
              <td class="tariff-current">${g.current?(g.current.active?money(g.current.amountMinor):'<span class="tariff-inactive">Inactive</span>'):'<span class="tariff-missing">Not configured</span>'}</td>
              <td><input aria-label="${esc(g.name)} proposed price" name="tariffAmount" ${disabled} ${amountAttrs} value="${esc(r.amount??'')}" class="${controls}" placeholder="—"></td>
              <td><input aria-label="${esc(g.name)} effective date" name="tariffDate" ${disabled} type="date" min="${esc(draft.matrix.today)}" value="${esc(r.date??'')}" class="${controls}"></td>
              <td><select aria-label="${esc(g.name)} change" name="tariffAction" ${disabled} class="${controls}">${option('price','Set price',r.action??'price')}${option('inactive','Set inactive',r.action??'price')}</select></td>
              <td>${g.scheduled?'<span class="tariff-scheduled">'+g.scheduled+' scheduled</span>':'—'}</td>
              <td><button type="button" class="service-edit" data-tariff-history="${esc(g.id)}" ${draft.row?'':'disabled'}>History</button></td></tr>`;
          }).join('')}</tbody></table></div>`:'<p class="service-empty-tariffs">No tariff groups are enabled for this facility.</p>'}
          ${draft.row&&draft.matrix.groups.some(g=>!g.available)?`<details class="tariff-past-groups"><summary>History for unavailable groups</summary>
            ${draft.matrix.groups.filter(g=>!g.available).map(g=>`<button type="button" class="service-edit" data-tariff-history="${esc(g.id)}">${esc(g.name)} history</button>`).join('')}</details>`:''}
          <div data-history-panel aria-live="polite"></div>
        </section>`}
        <div class="service-save-bar">
          <span role="status" data-draft-status>${esc(draftStatus())}</span>
          <button type="button" data-service-cancel class="service-secondary">Cancel</button>
          <button class="service-add" type="submit" ${branchLoading||saving?'disabled':''}>${selected?'Save changes':'Create service'}</button>
        </div>
      </form></section>`;
  }

  MODALS.bulkTariffDemo=()=>modalWrap(`${modalHead('Bulk tariff revision','Demonstration · pending confirmation')}
    <div class="space-y-4 px-6 py-5">
      <p class="text-sm text-slate-600">Preview a percentage adjustment for services in the current filters.</p>
      <div class="grid grid-cols-2 gap-3">
        <label class="text-xs text-slate-600">Revise by (%)<input type="number" value="5" class="${controls} mt-1"></label>
        <label class="text-xs text-slate-600">Apply to<select class="${controls} mt-1"><option>Standard &amp; insurance</option><option>Standard only</option><option>Insurance only</option></select></label>
      </div>
      <p class="text-xs text-slate-500">Demo only · tariff changes cannot be applied.</p>
    </div>
    <div class="flex justify-end gap-2 border-t border-slate-100 px-6 py-3"><button type="button" data-act="closeModal" class="btn">Close</button><button type="button" class="service-add" disabled>Apply revision</button></div>`,560);

  async function loadTariffGroups() {
    const data=await api(servicePath+'/tariff-groups');
    groups=data.items; groupManager=true; workspace=false; editingGroup=null; rerender();
  }
  function groupView() {
    const row=editingGroup??{};
    const visible=groups;
    return `<section class="rounded-xl border border-slate-200 bg-white p-5" aria-label="Tariff group management">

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
    const draft=drafts.get(facilityId);
    const matrix=draft.matrix;
    const reference=draft.row;
    if(!reference) {panel.textContent='Save the service to view tariff history.';return;}
    if(page==='initial') {historyGroup=groupId;historyPrevious=[];historyScheduled=[];}
    const params=new URLSearchParams({groupId,businessDate:matrix.today});
    if(page==='previous'&&historyPrevious.length) params.set('before',historyPrevious.at(-1).effectiveFrom);
    if(page==='scheduled'&&historyScheduled.length) params.set('scheduledAfter',historyScheduled.at(-1).effectiveFrom);
    panel.textContent='Loading tariff history…';
    try {
      const data=await api(servicePath+'/'+reference.id+'/tariffs/history'+scopedQuery(facilityId,Object.fromEntries(params)));
      if(historyGroup!==groupId||!workspace||!panel.isConnected) return;
      if(page!=='scheduled') {historyPrevious.push(...data.previous);hasMoreHistory=data.hasMorePrevious;}
      if(page!=='previous') {historyScheduled.push(...data.scheduled);hasMoreScheduled=data.hasMoreScheduled;}
      const group=matrix.groups.find(g=>g.id===groupId);
      const item=(r,label)=>`<li>${esc(label)} · ${esc(dateLabel(r.effectiveFrom))} · ${r.active?money(r.amountMinor):'Inactive'}${r.createdUser?' · '+esc(r.createdUser):''}</li>`;
      panel.innerHTML=`<h3 class="text-sm font-semibold">${esc(group.name)} · Tariff History</h3><ul class="mt-2 space-y-1 text-sm text-slate-600">${data.current?item(data.current,'Current'):'<li>Current · Not configured</li>'}${historyScheduled.map(r=>item(r,'Scheduled')).join('')}${historyPrevious.map(r=>item(r,'Superseded')).join('')}</ul>${hasMoreHistory?'<button type="button" data-history-older class="service-edit mt-2">Older revisions</button>':''}${hasMoreScheduled?'<button type="button" data-history-scheduled class="service-edit mt-2">More scheduled</button>':''}`;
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
    if(workspace && event.target.closest('[data-service-form]')) {
      if(event.target.name!=='workspaceFacility') dirty=true;
      event.target.setCustomValidity?.('');
      captureDraft(event.target.form,event.target);
    }
    if(isOpen()&&event.target.id==='service-search') applyFilters(event.target,'q');
  });
  document.addEventListener('change',event=>{
    if(!isOpen()) return;
    const control=event.target;
    if(control.name==='catalogueFacility'&&!loading) {
      const next=control.value;
      loading=true;
      void api(servicePath+'/options'+scopedQuery(next)).then(data=>{
        catalogueFacility=next;
        choices=data;
        const nextFilters={...filters,page:1};delete nextFilters.departmentId;
        return refresh(nextFilters);
      }).catch(e=>{alert(e.message);rerender();}).finally(()=>{loading=false;});
      return;
    }
    if(control.name==='workspaceFacility') {captureDraft(control.form);void loadFacility(control.value);return;}
    if(control.dataset.serviceFilter) applyFilters(control,control.dataset.serviceFilter);
    if(!workspace||!control.closest('[data-service-form]')) return;
    if(control.name==='tariffDate'||control.name==='sharedEffective') control.form.elements.sharedEffective?.setCustomValidity('');
    if(control.name==='departmentId') {
      const options=drafts.get(facilityId).options;
      const center=options.departments.find(d=>d.id===control.value)?.centerId;
      if(center&&options.centers.some(c=>c.id===center&&c.active)) control.form.elements.centerId.value=center;
    }
    dirty=true;
    captureDraft(control.form,control);
  });
  document.addEventListener('click',event=>{
    if(!isOpen()) return;
    const target=event.target.closest('button');
    if(!target) return;
    if(target.name==='service-category') applyFilters(target,'classification');
    const data=target.dataset;
    if(data.bulkTariffDemo!==undefined) {openModal('bulkTariffDemo');return;}
    if(data.tariffHistory) { void showTariffHistory(data.tariffHistory);return; }
    if(data.historyOlder!==undefined) { void showTariffHistory(historyGroup,'previous');return; }
    if(data.historyScheduled!==undefined) { void showTariffHistory(historyGroup,'scheduled');return; }
    if(data.groupCancel!==undefined) { editingGroup=null;rerender();return; }
    if(data.groupEdit) { editingGroup=groups.find(g=>g.id===data.groupEdit);rerender();return; }
    if(data.configureFacility!==undefined) {
      captureDraft(target.form);
      const draft=drafts.get(facilityId);
      draft.configured=true;draft.changed=true;dirty=true;rerender();return;
    }
    if(data.retryFacility!==undefined) {captureDraft(target.form);void loadFacility(facilityId);return;}
    if(data.serviceCancel!==undefined) {
      if(dirty&&!confirm('Discard unsaved changes?')) return;
      workspace=false; dirty=false; rerender(); return;
    }
    if(data.serviceRetry!==undefined) void refresh();
    if(data.servicePage) void refresh({...filters,page:Number(data.servicePage)});
    if(!catalogueCanWrite()||loading) return;
    if(data.serviceAdd!==undefined) void edit();
    if(data.serviceEdit) void edit(catalogue.items.find(row=>row.id===data.serviceEdit));
    if(data.serviceStatus) {
      const row=catalogue.items.find(row=>row.id===data.serviceStatus);
      void mutate(servicePath+'/'+row.id+'/status'+scopedQuery(catalogueFacility),{active:!row.active,revision:row.revision},refresh,'Service status saved');
    }
  });
  const flags=['autoProcessable','sendToPatient','isExternal'];
  function captureDraft(form,control) {
    if(!form||branchLoading||saving) return;
    const values=new FormData(form);
    shared={name:values.get('name')??shared.name,classification:values.get('classification')??shared.classification};
    const draft=drafts.get(facilityId);
    if(!draft?.configured||!facilities.find(f=>f.facilityId===facilityId)?.canEdit) return;
    if(control&&!['name','classification','workspaceFacility'].includes(control.name)) {
      draft.changed=true;
      form.querySelector('[data-draft-status]').textContent=draftStatus();
    }
    for(const name of ['code','departmentId','centerId','groupId','serviceCategory','cptCode','applicableGender','sortOrder','standard','insurance','gstPercent','sharedEffective']) {
      if(values.has(name)) draft.values[name]=values.get(name);
    }
    draft.values.active=values.has('active');
    draft.values.visitTypeIds=values.getAll('visitTypeIds');
    for(const key of flags) {
      if(control?.name===key||draft.values[key]!==undefined&&draft.values[key]!==null) draft.values[key]=values.has(key);
    }
    for(const row of form.querySelectorAll('[data-tariff-row]')) {
      const value=name=>row.querySelector('[name='+name+']').value;
      draft.values.tariffs[row.dataset.tariffRow]={amount:value('tariffAmount'),date:value('tariffDate'),action:value('tariffAction')};
    }
  }

  function configuration(draft) {
    const row=draft.values;
    const amountOk=value=>/^[0-9]{1,8}(\.[0-9]{1,2})?$/.test(value)&&minorUnits(value)<=2147483647;
    const required=(ok,field,message)=>{if(!ok) throw Object.assign(new Error(message),{field});};
    required(row.code?.trim(),'code','Enter a service code.');
    required(row.departmentId,'departmentId','Choose a department.');
    required(row.centerId,'centerId','Choose a service center.');
    required(amountOk(row.standard),'standard','Enter a standard tariff from ₹0 to ₹2,14,74,836.47.');
    required(!row.insurance||amountOk(row.insurance),'insurance','Enter a valid insurance or corporate tariff.');
    required(row.gstPercent!=='','gstPercent','Choose GST.');
    required(!row.sortOrder||/^\d+$/.test(row.sortOrder)&&Number(row.sortOrder)<=2147483647,'sortOrder','Enter a valid sort order.');
    const tariffs=[];
    for(const group of draft.matrix.groups.filter(g=>g.available)) {
      const proposal=row.tariffs[group.id];
      if(!proposal||(!proposal.amount.trim()&&proposal.action==='price')) continue;
      const active=proposal.action==='price';
      const effectiveFrom=proposal.date||row.sharedEffective;
      required(effectiveFrom,proposal.date?null:'sharedEffective','Choose an effective date.');
      required(effectiveFrom>=draft.matrix.today,null,group.name+' · Choose today or a future effective date.');
      required(!active||amountOk(proposal.amount.trim()),null,group.name+' · Enter a valid proposed amount.');
      const amountMinor=active?minorUnits(proposal.amount.trim()):null;
      if(group.current&&!group.scheduled&&group.current.active===active&&group.current.amountMinor===amountMinor) continue;
      required(row.active,'active',group.name+' · Make the service available at this facility before setting a tariff.');
      tariffs.push({groupId:group.id,effectiveFrom,amountMinor,active});
    }
    return {code:row.code,departmentId:row.departmentId,centerId:row.centerId,groupId:row.groupId||null,
      standardMinor:minorUnits(row.standard),insuranceMinor:row.insurance?minorUnits(row.insurance):null,
      gstPercent:Number(row.gstPercent),active:row.active,visitTypeIds:row.visitTypeIds,
      serviceCategory:row.serviceCategory||null,applicableGender:row.applicableGender||null,cptCode:row.cptCode||null,
      sortOrder:row.sortOrder?Number(row.sortOrder):null,
      ...Object.fromEntries(flags.map(key=>[key,row[key]??null])),tariffs};
  }

  function showSaveError(message,field) {
    workspaceError=message;
    const alert=document.querySelector('[data-service-error]');
    if(!alert) return;
    alert.hidden=false;
    alert.textContent=message;
    const input=field&&document.querySelector('[data-service-form]')?.elements[field];
    if(input?.setCustomValidity) {
      input.setCustomValidity(message);
      input.reportValidity();
    } else {
      alert.tabIndex=-1;
      alert.focus();
    }
  }

  async function submitWorkspace(form) {
    if(saving||branchLoading) return;
    captureDraft(form);
    if(!shared.name.trim()||!shared.classification) {
      showSaveError('Enter a service name and choose a classification.',shared.name.trim()?'classification':'name');return;
    }
    const original=drafts.get(catalogueFacility);
    const sharedChanged=selected&&(selected.name!==shared.name.trim()||selected.classification!==shared.classification);
    const pending=[...drafts].filter(([,draft])=>draft.configured&&draft.changed);
    if(!pending.length&&original?.configured&&(!selected||sharedChanged)) pending.push([catalogueFacility,original]);
    const useWorkspace=!!identity
      || !selected&&canExtend&&pending.every(([id])=>facilities.find(f=>f.facilityId===id).explicitEdit)
      || !identity&&pending.some(([id])=>id!==catalogueFacility);
    if(useWorkspace&&selected&&!identity&&!pending.some(([id])=>id===catalogueFacility)) pending.push([catalogueFacility,original]);
    if(!pending.length) {workspaceError='';workspace=false;dirty=false;rerender();return;}
    const branches=[];
    for(const [id,draft] of pending) {
      try {branches.push({facilityId:id,id:draft.row?.id,revision:draft.row?.revision,configuration:configuration(draft)});}
      catch(err) {
        if(id!==facilityId) await loadFacility(id);
        showSaveError(facilities.find(f=>f.facilityId===id).name+' · '+err.message,err.field);
        return;
      }
    }
    saving=true;
    workspaceError='';
    const submit=form.querySelector('[type=submit]');
    const label=submit.textContent;
    submit.textContent='Saving…';
    form.inert=true;
    try {
      if(useWorkspace) await api(servicePath+'/workspace',{body:{...shared,logicalId:identity?.id,revision:identity?.revision,branches}});
      else {
        const [branch]=branches;
        const path=branch.id?servicePath+'/'+branch.id+'/edit':servicePath;
        await api(path+scopedQuery(branch.facilityId),{body:{...shared,...branch.configuration,revision:branch.revision}});
      }
      workspace=false;dirty=false;
      if(!selected&&!branches.some(b=>b.facilityId===catalogueFacility)) {
        catalogueFacility=branches[0].facilityId;
        choices=drafts.get(catalogueFacility).options;
        filters={};
      }
      await refresh();
    } catch(error) {form.inert=false;showSaveError(error.message);}
    finally {saving=false;form.inert=false;submit.textContent=label;}
  }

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
    if(isOpen()&&canWrite()) void submitWorkspace(form);
  });
  window.addEventListener('beforeunload',event=>{if(workspace&&dirty){event.preventDefault();event.returnValue='';}});
  document.addEventListener('click',event=>{
    if(!workspace) return;
    const nav=event.target.closest('a[href], [data-act="admHome"], [data-act="set"], [data-act="go"]');
    if(!nav||nav.closest('[data-service-form]')) return;
    if(saving||dirty&&!confirm('Discard unsaved changes?')) {event.preventDefault();event.stopImmediatePropagation();return;}
    if(nav.dataset.act!=='admHome') {workspace=false;dirty=false;}
    else dirty=false;
  },true);
  function back() {
    if(!workspace) return false;
    if(workspace&&dirty&&!confirm('Discard unsaved changes?')) return true;
    workspace=false;dirty=false;rerender();
    return true;
  }
  return {open,openGroups:loadTariffGroups,view,heading,back,isNested:()=>workspace};
}
