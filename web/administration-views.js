// Screens whose persisted fields differ from the browser-only prototype.
export function installAdministrationViews(ui) {
  const {ACT,MODALS,DB,S,api,mutate,esc,card,cardHead,field,input,btn,select,table,td,searchBox,badge,timeZone,
    modalWrap,modalHead,modalFoot,openModal,setPath,render,toast}=ui;
  const state=S.b1;
  const config='/admin/configuration';
  const accessPath='/admin/access';
  const roleTab='Role Master & Employee Role Map';
  const auditSubjects={
    'his.patients':'Patient registration','his.service_centers':'Service center','his.departments':'Department',
    'his.administration_groups':'Group Master',
    'his.services':'Services & Tariff Master',
    'his.roles':'Role','his.role_permissions':'Role permission','his.employee_roles':'Staff role assignment',
    'his.hospital_settings':'Hospital settings','his.hospital_visit_types':'Visit type',
    'his.soap_templates':'SOAP template','his.opd_schedule_templates':'Weekly OPD schedule','his.consultant_days':'Consultant schedule',
  };
  const auditTagTones={
    Created:'teal',Activated:'teal',Deactivated:'amber',Removed:'red',Assigned:'teal',Granted:'teal',Revoked:'amber',
    'Name changed':'blue','Name set':'blue','Duration changed':'blue','Location changed':'blue',
    'Type changed':'blue','Service center changed':'blue',
    'Parent changed':'blue','Ledger mapping changed':'blue',
  };
  const sections=['Chief Complaints','History of Present Illness','Medication History','Surgical History'];
  const box=(title,subtitle,body)=>card(cardHead(esc(title),esc(subtitle))+'<div class="space-y-3 p-4">'+body+'</div>');
  const grid=(body)=>'<div class="grid grid-cols-2 gap-3">'+body+'</div>';
  const button=(label,act,options={})=>btn(esc(label),{act,...options});
  const fmt=(value)=>esc(value??'—');
  const heading=(text)=>'<h3 class="text-[13px] font-semibold text-slate-700">'+esc(text)+'</h3>';
  const note=(text)=>'<p class="text-[12px] leading-relaxed text-slate-500">'+esc(text)+'</p>';
  const optional=(id)=>id?{id}:{};
  const ref=(path,label,opts)=>field(label,select(path,opts));
  const text=(path,label,attrs={})=>field(label,input(path,attrs));
  const tick=(label,path,value)=>button(label,'set',{v:value?'primary':'ghost',
    attrs:`data-path="${path}" data-val="${!value}" aria-pressed="${value}"`});
  const action=(label,act,attrs,options={})=>button(label,act,{attrs,...options});
  const tr=(cells)=>'<tr>'+cells.join('')+'</tr>';
  const showModal=(title,desc,body,actionName,submit='Save changes')=>
    modalWrap(modalHead(title,desc)+'<div class="space-y-3 p-5">'+body+'</div>'+
      modalFoot(button('Cancel','closeModal')+button(submit,actionName,{v:'primary',icon:'check'})),620);
  const setupForm=(type,value)=>{S.form={...value};openModal(type);};
  const post=(path,body,tab,message)=>void mutate(path,body,()=>load(tab),message);
  const baselineSettings=async()=>{
    state.settings=await api(config+'/settings');
    state.displayName=state.settings.displayName;
    S.adm.fu=state.settings.followUpDays;
    DB.settings={...state.settings};
  };
  const visitRows=async()=>{state.visits=await api(config+'/visits');DB.visitTypes=state.visits;};
  const chooseSchedule=()=>{
    const consultantId=state.consultantId;
    const current=state.schedule.templates.find(row=>row.consultantId===consultantId);
    state.scheduleEdit={
      consultantId,weekdays:[false,false,false,false,false,false,false],
      morningStart:'09:00',morningTokens:4,eveningOn:!!current?.eveningStart,eveningStart:'16:00',eveningTokens:4,slotMinutes:'30',revision:0,
      ...current,
    };
    state.scheduleEdit.weekdays=Array.from({length:7},(_,i)=>current?.weekdays.includes(i)??false);
    state.scheduleEdit.morningStart=state.scheduleEdit.morningStart.slice(0,5);
    state.scheduleEdit.eveningStart=(state.scheduleEdit.eveningStart??'16:00').slice(0,5);
    state.scheduleEdit.slotMinutes=String(state.scheduleEdit.slotMinutes);
  };
  async function load(tab) {
    if(tab==='Hospital Settings'||tab==='Follow-up Duration Config') await baselineSettings();
    if(tab==='Visit Type Master') await visitRows();
    if(tab===roleTab) {
      state.access=await api(accessPath);
      state.employee=state.access.employees.some(row=>row.id===state.employee)?state.employee:state.access.employees[0]?.id??'';
      state.pickedRole=state.access.roles.some(row=>row.id===state.pickedRole)?state.pickedRole:state.access.roles[0]?.id??'';
    }
    if(tab==='Audit Log') {
      state.audit=await api('/admin/audit');
      state.auditSearch='';
    }
    if(tab==='SOAP Master'||tab==='OPD Scheduling Master') {
      state.references=await api(config+'/references');
      if(tab==='SOAP Master'){
        state.soap=await api(config+'/soap');
        state.soapDepartment=state.soapDepartment??'';
        state.soapSection=state.soapSection??'';
      } else {
        state.schedule=await api(config+'/schedule');
        state.consultantId=state.consultantId??state.references.consultants.find(row=>row.active)?.id??'';
        state.date=state.date??state.schedule.window.today;
        chooseSchedule();
      }
    }
  }

  function settingsView() {
    const settings=state.settings;
    return box('Hospital Settings','Non-financial configuration for this facility',grid(
      text('S.b1.displayName','Hospital display name')+
      `<div><span class="text-sm text-slate-500">Time zone</span><p>${fmt(settings.timeZone)}</p></div>`)+
      note('Legal identity, GST, numbering, business date and time-zone changes require a separate approved workflow.')+
      button('Save settings','b1SettingsSave',{v:'primary',icon:'check'}));
  }
  function followUp() {
    return grid(box('Follow-up validity window','Current setting: '+state.settings.followUpDays+' days',
      text('S.adm.fu','Follow-up duration (days) *',{isNum:true})+
      button('Save configuration','fuSave',{v:'primary',icon:'check'}))+
      box('Classification reference','Same consultant',
        note('New Visit · first consultation. Follow-up Visit · returns within the saved window. Revisit · returns after the window.')+
        note('Configured for future classification integration. Existing consultations, visits and tariffs are not changed.')));
  }

  function visitView() {
    const rows=state.visits.map(row=>tr([td(fmt(row.code)),td(fmt(row.name)),td(fmt(row.rule)),td(fmt(row.description)),
      td(fmt(row.active?'Active':'Inactive')),
      td(action('Edit','vtEdit',`data-id="${esc(row.id)}"`)+(row.builtin?'':action(row.active?'Deactivate':'Activate','vtToggle',`data-id="${esc(row.id)}"`)))]));
    return box('Visit Type Master','Built-in classification and manual types',
      button('Add visit type','vtAdd',{v:'primary',icon:'plus'})+
      table(['Code','Visit type','Classification','Description','Status',''],rows));
  }
  const visitSave=(value)=>post(config+'/visits',{
    ...optional(value.id),code:value.code,name:value.name,description:value.description,color:value.color,
    active:value.active,revision:value.revision,
  },'Visit Type Master','Visit type saved');
  ACT.vtAdd=()=>setupForm('batchVisit',{code:'',name:'',description:'',color:'violet',active:true,revision:0});
  ACT.vtEdit=({id})=>setupForm('batchVisit',state.visits.find(row=>row.id===id));
  ACT.vtSave=()=>visitSave(S.form);
  ACT.vtToggle=({id})=>{const row=state.visits.find(item=>item.id===id);visitSave({...row,active:!row.active});};
  MODALS.batchVisit=()=>showModal(S.form.id?'Edit visit type':'Add visit type','Visit Type Master',grid(
    text('S.form.code','Code *',{attrs:S.form.builtin?'readonly':''})+text('S.form.name','Visit type name *')+
    text('S.form.description','Description')+ref('S.form.color','Badge colour',['teal','emerald','amber','violet','slate'])),
    'vtSave','Save');

  function soapView() {
    const departments=state.references.departments.filter(row=>row.active);
    const rows=state.soap.filter(row=>(!state.soapDepartment||row.departmentId===state.soapDepartment)&&(!state.soapSection||row.section===state.soapSection));
    return box('SOAP Master','Clinical templates by department and consultant',
      grid(ref('S.b1.soapDepartment','Department',[['','All departments'],...departments.map(row=>[row.id,row.name])])+
        ref('S.b1.soapSection','Section',[['','All sections'],...sections]))+
      button('Add template','b1SoapAdd',{v:'primary',icon:'plus'})+
      table(['Section','Department','Scope','Priority','Template text','Default','Status',''],
        rows.map(row=>tr([td(fmt(row.section)),td(fmt(state.references.departments.find(d=>d.id===row.departmentId)?.name)),
          td(fmt(state.references.consultants.find(c=>c.id===row.consultantId)?.name??'Department')),
          td(fmt(row.priority)),td(fmt(row.text)),td(row.isDefault?'Default':'—'),td(row.active?'Active':'Inactive'),
          td(action('Edit','b1SoapEdit',`data-id="${esc(row.id)}"`))]))));
  }
  ACT.b1SoapAdd=()=>setupForm('batchSoap',{departmentId:state.soapDepartment,consultantId:'',section:sections[0],priority:'1',
    text:'',isDefault:false,active:true,revision:0});
  ACT.b1SoapEdit=({id})=>{
    const row=state.soap.find(item=>item.id===id);
    setupForm('batchSoap',{...row,priority:String(row.priority),consultantId:row.consultantId??''});
  };
  ACT.b1SoapSave=()=>{
    const f=S.form;
    post(config+'/soap',{...optional(f.id),departmentId:f.departmentId,consultantId:f.consultantId||null,
      section:f.section,priority:Number(f.priority),text:f.text,isDefault:f.isDefault,active:f.active,revision:f.revision},
    'SOAP Master','Template saved');
  };
  MODALS.batchSoap=()=>{
    const departments=state.references.departments.filter(row=>row.active);
    const consultants=state.references.consultants.filter(row=>row.active&&row.departmentId===S.form.departmentId);
    return showModal(S.form.id?'Edit SOAP template':'Add SOAP template','SOAP Master',grid(
      ref('S.form.section','Section',sections)+
      ref('S.form.departmentId','Department',[['','Select department'],...departments.map(row=>[row.id,row.name])])+
      ref('S.form.consultantId','Scope',[['','Department-wise'],...consultants.map(row=>[row.id,row.name])])+
      ref('S.form.priority','Priority order',Array.from({length:9},(_,i)=>[String(i+1),'Priority '+(i+1)])))+
      field('Template text *',`<textarea data-bind="S.form.text" aria-label="Template text *" class="w-full rounded border p-2" maxlength="1500">${esc(S.form.text)}</textarea>`)+
      tick('Set as default','S.form.isDefault',S.form.isDefault)+tick('Active','S.form.active',S.form.active),
      'b1SoapSave','Save template');
  };

  function scheduleView() {
    const current=state.scheduleEdit;
    const consultants=state.references.consultants.filter(row=>row.active);
    const dates=state.schedule.days.filter(row=>row.consultantId===state.consultantId);
    const roster=box('Consultants','Available staff identities from this facility',
      ref('S.b1.consultantId','Consultant',[['','Choose consultant'],...consultants.map(row=>[row.id,row.name])])+
      button('Load schedule','b1ScheduleLoad',{v:'secondary'})+
      table(['Date','Availability'],dates.map(row=>tr([td(fmt(row.date)),td(fmt(row.availability))]))));
    const weekly=box('Weekly OPD schedule','Save the template before publishing a dated roster',
        heading('Available days of the week')+
        ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map((label,i)=>tick(label,'S.b1.scheduleEdit.weekdays.'+i,current.weekdays[i])).join(' ')+
        heading('Morning session')+
        grid(text('S.b1.scheduleEdit.morningStart','Start time')+text('S.b1.scheduleEdit.morningTokens','Total tokens / slots',{isNum:true}))+
        tick('Evening session','S.b1.scheduleEdit.eveningOn',current.eveningOn)+
        (current.eveningOn?grid(text('S.b1.scheduleEdit.eveningStart','Evening start')+text('S.b1.scheduleEdit.eveningTokens','Evening tokens',{isNum:true})):'')+
        ref('S.b1.scheduleEdit.slotMinutes','Consultation slot duration',['10','15','20','30'])+
        button('Save schedule','b1ScheduleSave',{v:'primary',icon:'check'}));
    const dated=box('Dated roster','Booking window '+state.schedule.window.today+' to '+state.schedule.window.last,
        text('S.b1.date','Dated roster date (YYYY-MM-DD)')+
        action('Publish slots','b1ScheduleDay','data-operation="publish"',{v:'primary'})+
        action('Add leave','b1ScheduleDay','data-operation="leave"')+
        action('Remove leave','b1ScheduleDay','data-operation="open"')+
        note('Publishing only creates a missing roster. Active appointments block leave; existing slots stay intact.'));
    return grid(roster+weekly)+'<div class="mt-3">'+dated+'</div>';
  }
  ACT.b1ScheduleLoad=()=>{chooseSchedule();render();};
  ACT.b1ScheduleSave=()=>{
    const current=state.scheduleEdit;
    if(!current.consultantId||state.consultantId!==current.consultantId) return toast('Load the selected consultant first','','warn');
    post(config+'/schedule',{consultantId:current.consultantId,weekdays:current.weekdays.flatMap((on,i)=>on?[i]:[]),
      morningStart:current.morningStart,morningTokens:Number(current.morningTokens),
      eveningStart:current.eveningOn?current.eveningStart:null,eveningTokens:current.eveningOn?Number(current.eveningTokens):0,
      slotMinutes:Number(current.slotMinutes),revision:current.revision},'OPD Scheduling Master','Weekly template saved');
  };
  ACT.b1ScheduleDay=({operation})=>post(config+'/schedule/day',{consultantId:state.consultantId,date:state.date,operation},
    'OPD Scheduling Master','Dated roster saved');

  const roleSelected=()=>state.access.roles.find(row=>row.id===state.pickedRole);
  const permissionRows=(grants,edit)=>(state.access.modules.map(module=>'<section class="space-y-1 pb-3">'+heading(module.label)+module.features.map(feature=>
    '<div class="flex items-center gap-2 rounded bg-slate-50 px-3 py-2"><span class="min-w-40 text-sm">'+esc(feature.label)+'</span>'+
    feature.actions.map(action=>{
      const assigned=grants.includes(action.key);
      return edit && state.access.delegable.includes(action.key)
        ? button(action.label,'b1RolePermission',{v:assigned?'primary':'ghost',
          attrs:`data-key="${esc(action.key)}" aria-label="${esc(feature.label+': '+action.label)}" aria-pressed="${assigned}"`})
        : `<span class="rounded bg-white px-2 text-xs ${assigned?'text-teal-700':'text-slate-500'}">${assigned?'✓ ':''}${esc(action.label)}</span>`;
    }).join('')+'</div>').join('')+'</section>').join(''));
  function roleView() {
    const role=roleSelected();
    return '<div class="grid grid-cols-[270px_minmax(0,1fr)] gap-3">'+box('Hospital roles','Built-in role templates are protected',
      button('Add role','b1RoleNew',{v:'primary',icon:'plus'})+
      state.access.roles.map(row=>action(row.name,'b1RolePick',`data-id="${esc(row.id)}"`,{v:row.id===role?.id?'primary':'secondary'})).join(' '))+
      box(role?.name??'Role permissions',role?.editable?'Facility role':'Read-only template',
        (role?.editable?action('Edit role','b1RoleNew',`data-id="${esc(role.id)}"`):'')+permissionRows(role?.permissions??[],false))+'</div>';
  }
  function mappingView() {
    const employee=state.access.employees.find(row=>row.id===state.employee);
    return grid(box('Employee role assignment','Existing staff identities',
      ref('S.b1.employee','Employee',state.access.employees.map(row=>[row.id,row.name]))+
      state.access.roles.map(role=>{
        const assigned=employee?.roleIds.includes(role.id);
        return `<div class="flex items-center justify-between border-b py-2"><span>${esc(role.name)}</span>`+
          (!role.editable?fmt(assigned?'Built-in assignment':'Built-in template'):
            action(assigned?'Remove':'Assign','b1RoleAssign',`data-id="${esc(role.id)}" data-assigned="${!assigned}"`,{disabled:!assigned&&!role.active}))+'</div>';
      }).join(''))+
      box('Employees & mapped roles','Facility roster',table(['Employee','Assigned roles'],
        state.access.employees.map(e=>tr([td(fmt(e.name)),td(fmt(e.roleIds.map(id=>state.access.roles.find(r=>r.id===id)?.name).filter(Boolean).join(', '))) ])))));
  }
  ACT.b1RolePick=({id})=>{state.pickedRole=id;render();};
  ACT.b1RoleNew=({id})=>{
    const current=state.access.roles.find(role=>role.id===id);
    setupForm('batchRole',current?{...current,permissions:[...current.permissions]}:{name:'',description:'',active:true,permissions:[]});
  };
  ACT.b1RolePermission=({key})=>{
    const grants=S.form.permissions;
    S.form.permissions=grants.includes(key)?grants.filter(permission=>permission!==key):[...grants,key];
    render();
  };
  ACT.b1RoleSave=()=>{
    const {id,name,description,permissions,active,revision}=S.form;
    post(accessPath+'/roles'+(id?'/'+id:''),{name,description,permissions,active,...(id?{revision}:{})},roleTab,'Role saved');
  };
  ACT.b1RoleAssign=({id,assigned})=>post(accessPath+'/mapping',{employeeId:state.employee,roleId:id,assigned:assigned==='true'},roleTab,'Assignment saved');
  MODALS.batchRole=()=>showModal(S.form.id?'Edit role':'Add role','Feature permissions by module',
    grid(text('S.form.name','Role name *')+text('S.form.description','Description'))+
    tick('Active','S.form.active',S.form.active)+permissionRows(S.form.permissions,true),'b1RoleSave');

  function auditEvent({source,action,prior,after}) {
    const subject=auditSubjects[source]??'Record';
    const name=after?.name??prior?.name??after?.section??prior?.section;
    let detail=name?subject+' · '+name:subject;
    const tags=[];
    if(source==='his.hospital_settings' && after) {
      if(after.display_name && prior?.display_name!==after.display_name) {
        tags.push(prior?.display_name?'Name changed':'Name set');
        detail='Hospital display name · '+(prior?.display_name?prior.display_name+' → ':'')+after.display_name;
      }
      if(Number.isInteger(prior?.follow_up_days) && Number.isInteger(after?.follow_up_days) &&
        prior.follow_up_days!==after.follow_up_days) {
        detail=(tags.length?detail+' · ':'')+'Follow-up duration · '+prior.follow_up_days+' → '+after.follow_up_days+' days';
        tags.push('Duration changed');
      }
    }
    if(action==='UPDATE') {
      if(prior?.name && after?.name && prior.name!==after.name) {
        tags.push('Name changed');
        detail=subject+' · '+prior.name+' → '+after.name;
      }
      if(typeof prior?.active==='boolean' && typeof after?.active==='boolean' && prior.active!==after.active) {
        tags.push(after.active?'Activated':'Deactivated');
      }
      for(const [key,label] of [['location','Location'],['type','Type']]) {
        if(typeof prior?.[key]==='string' && typeof after?.[key]==='string' && prior[key]!==after[key]) {
          tags.push(label+' changed');
          detail+=' · '+label+' '+(prior[key]||'Not set')+' → '+(after[key]||'Not set');
        }
      }
      if(after?.mapping_changed) tags.push('Service center changed');
      if(source==='his.services') {
        if(prior?.classification!==after?.classification) tags.push('Classification changed');
        if(['standard_minor','insurance_minor','gst_percent'].some(key=>prior?.[key]!==after?.[key])) tags.push('Tariff changed');
        if(['department_id','service_center_id','service_group_id'].some(key=>prior?.[key]!==after?.[key])) tags.push('Mapping changed');
      }
      if(source==='his.administration_groups') {
        if(prior?.parent_id!==after?.parent_id) tags.push('Parent changed');
        if(['op_income_id','ip_income_id','op_discount_id','ip_discount_id'].some(key=>prior?.[key]!==after?.[key])) {
          tags.push('Ledger mapping changed');
        }
      }
    }
    if(!tags.length) {
      const tag=source==='his.role_permissions'?{INSERT:'Granted',DELETE:'Revoked'}[action]:
        source==='his.employee_roles' && action==='INSERT'?'Assigned':undefined;
      tags.push(tag??{INSERT:'Created',UPDATE:'Updated',DELETE:'Removed'}[action]??'Changed');
    }
    return {tags,detail};
  }
  function auditView() {
    const q=state.auditSearch.trim().toLowerCase();
    const {items,next}=state.audit;
    const rows=items.map(row=>({
      time:row.time,
      user:row.actorId?(row.actorName||'Unknown staff member'):'Database maintenance',
      module:row.source==='his.patients'?'OP Management':'Administration',
      event:auditEvent(row),
    })).filter(row=>[row.user,row.module,...row.event.tags,row.event.detail].join(' ').toLowerCase().includes(q));
    const clock=new Intl.DateTimeFormat('en-IN',{timeZone:timeZone(),hour:'2-digit',minute:'2-digit',hour12:true});
    const date=new Intl.DateTimeFormat('en-IN',{timeZone:timeZone(),day:'numeric',month:'short',year:'numeric'});
    const today=date.format(new Date());
    const rowsHtml=rows.map(row=>{
      const timestamp=new Date(row.time);
      const day=date.format(timestamp);
      const event=`<div class="flex flex-wrap items-baseline gap-x-2 gap-y-1">${row.event.tags.map(tag=>badge(esc(tag),auditTagTones[tag]??'slate')).join('')}<span class="min-w-0">${esc(row.event.detail)}</span></div>`;
      return `<tr class="hover:bg-slate-50">${td(clock.format(timestamp).toUpperCase()+
        (day===today?'':`<span class="block text-[11px]">${esc(day)}</span>`),'text-slate-500')}${td(esc(row.user))}${
        td(badge(row.module,'slate'))}${td(event,'whitespace-normal! [overflow-wrap:anywhere]')}</tr>`;
    });
    return card(`<div class="flex items-center gap-3 px-5 py-3">${searchBox('S.b1.auditSearch','Search user, module or event','w-80 min-w-0')}<span class="ml-auto shrink-0 text-[12px] text-slate-500">${rows.length} of ${items.length}${next?' loaded':''} events</span></div>${
      table(['Time','User','Module','Event'],rowsHtml,{empty:'No audit events match'})}${
      next?'<div class="flex justify-end border-t border-slate-100 px-5 py-3">'+button('Load older events','b1AuditNext')+'</div>':''}`);
  }
  ACT.b1AuditNext=async()=>{
    const current=state.audit;
    if(!current.next || current.loading) return;
    current.loading=true;
    try {
      const page=await api('/admin/audit?'+new URLSearchParams(current.next));
      if(state.audit!==current || S.adm.tab!=='Audit Log') return;
      state.audit={items:[...current.items,...page.items],next:page.next};
      render();
    } catch(error) {
      if(state.audit===current && S.adm.tab==='Audit Log') toast('Could not load older events',esc(error.message),'warn');
    } finally {
      current.loading=false;
    }
  };
  ACT.b1SettingsSave=()=>post(config+'/settings',{displayName:state.displayName,revision:state.settings.revision},'Hospital Settings','Settings saved');
  ACT.fuSave=()=>post(config+'/settings',{followUpDays:Number(S.adm.fu),revision:state.settings.revision},'Follow-up Duration Config','Configuration saved');
  const screens={'Hospital Settings':settingsView,'Follow-up Duration Config':followUp,'Visit Type Master':visitView,
    'SOAP Master':soapView,'OPD Scheduling Master':scheduleView,'Audit Log':auditView,
    [roleTab]:()=>`<div class="mb-3 flex gap-2">${action('Role Master','set','data-path="S.adm.rbacTab" data-val="Role Master"')}${action('Employee Role Mapping','set','data-path="S.adm.rbacTab" data-val="Employee Role Mapping"')}</div>`+
      (S.adm.rbacTab==='Employee Role Mapping'?mappingView():roleView())};
  return {load,render:tab=>screens[tab]?.()};
}
