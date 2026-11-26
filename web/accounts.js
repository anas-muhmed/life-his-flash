import { api } from './http.js';
import { accountTree } from './account-tree.js';
import { btn, drawIcons, esc, ic, pageHead } from './ui.js';
import './accounts.css';

const tabs={groups:{title:'Account Group Master',name:'Group Master',noun:'Group',permission:'finance.account-groups',icon:'folder-tree'},
  ledgers:{title:'Ledger Master',name:'Ledger Master',noun:'Ledger',permission:'finance.ledgers',icon:'book-open-text'}};
const createType='finance.account-types.create';
const editorId='accounts-editor';
const blank=()=>({id:null,code:'',name:'',parentId:'',groupId:'',typeId:'',address:'',active:true});
const rootTones={asset:'teal',liability:'violet',income:'blue',expense:'amber'};

function status(active) {
  return `<span class="account-status ${active?'account-active':''}"><span aria-hidden="true"></span>${active?'Active':'Inactive'}</span>`;
}
function action(label, name, id, extra='') {
  return `<button type="button" data-action="accounts-${name}" ${id?`data-id="${esc(id)}"`:''} ${extra}>${label}</button>`;
}
function input(label,name,value,limit,editable) {
  return `<label><span class="label">${label} <span aria-hidden="true">*</span></span><input class="input" id="accounts-${name}"
    name="${name}" value="${esc(value)}" maxlength="${limit}" ${editable?'required':'readonly'} autocomplete="off"></label>`;
}

export function createAccounts({render,can,scope,safeMessage,modal,dialog}) {
  const allows=(tab,verb)=>can(tabs[tab].permission+'.'+verb);
  const fresh=()=>({tab:'groups',data:null,model:null,loading:false,busy:false,error:'',notice:'',form:blank(),open:new Set(),
    search:'',picker:{open:false,query:'',index:-1}});
  let state=fresh(), sequence=0;
  const current=()=>tabs[state.tab];
  const isGroup=()=>state.tab==='groups';
  const allowed=()=>allows('groups','view')||allows('ledgers','view');
  const editable=()=>!state.busy && (!isGroup()||!state.form.rootKind) && allows(state.tab,state.form.id?'edit':'create');
  const parentKey=()=>isGroup()?'parentId':'groupId';
  const parentLocked=()=>!editable()||(isGroup()&&!!state.form.id);
  const pickerOptions=()=>state.model.groups.filter(({item})=>item.active &&
    (item.code+' '+item.name).toLowerCase().includes(state.picker.query.trim().toLowerCase()));

  function setData(data) {
    state.data=data;
    state.model=accountTree(data.groups,data.ledgers??[],data.types??[]);
  }
  function resetForm(parent='') {
    state.form={...blank(),[parentKey()]:parent};
    state.picker={open:false,query:'',index:-1};
    state.error='';
  }
  function focus(id) { document.getElementById(id)?.focus(); }

  async function load({reset=false}={}) {
    if(!allowed()||state.busy) return;
    if(!allows(state.tab,'view')) state.tab='ledgers';
    const staff=scope(), request=++sequence;
    state.loading=true;
    state.error='';
    render();
    try {
      const data=await api('/accounts/'+state.tab);
      if(request!==sequence||staff!==scope()) return;
      setData(data);
      if(reset) {
        const currentItem=(isGroup()?data.groups:data.ledgers)?.find(item=>item.id===state.form.id);
        resetForm();
        if(currentItem) state.form={...blank(),...currentItem};
        state.notice='Workspace refreshed.';
      }
    } catch(error) {
      if(request===sequence&&staff===scope()) state.error=safeMessage(error);
    } finally {
      if(request===sequence&&staff===scope()) {state.loading=false; render();}
    }
  }

  function treeRows() {
    const rows=state.model.rows(state.open,state.search,state.form.id);
    if(!rows.length) return '<p class="p-5 text-slate-600" role="status">No matching records.</p>';
    return rows.map(({item,depth,ledger,hasChildren,expanded,selected,type})=>{
      const groupAction=isGroup()?'Add subgroup':'Add ledger';
      const kind=ledger?'Ledger':'Group';
      const indent=Math.min(depth,12)*12;
      return `<li class="account-row ${selected?'account-selected':''}" style="--account-indent:${indent}px" data-kind="${kind}"
        data-code="${esc(item.code)}" data-depth="${depth+1}">
        ${!ledger&&hasChildren&&!state.search.trim()
          ? action(ic(expanded?'chevron-down':'chevron-right'),'toggle',item.id,
            `class="account-expand" aria-label="${expanded?'Collapse':'Expand'} ${esc(item.name)}" aria-expanded="${expanded}"`)
          : '<span class="account-expand" aria-hidden="true"></span>'}
        <span class="account-node-icon account-tone-${rootTones[item.rootKind]??'plain'}">${ic(ledger?'file-text':expanded?'folder-open':'folder')}</span>
        ${action(`<span class="account-code">${esc(item.code)}</span><span class="account-node-name" title="${esc(item.name)}">${esc(item.name)}</span>
          ${ledger?'':'<span class="account-kind" title="Group">Group</span>'}`,ledger||isGroup()?'pick':'toggle',item.id,
          `class="account-node" ${ledger||isGroup()?`aria-current="${selected?'true':'false'}"`:
            hasChildren&&!state.search.trim()?`aria-expanded="${expanded}"`:'disabled'}`)}
        ${status(item.active)}
        ${!ledger&&item.active&&allows(state.tab,'create')
          ? action(`${ic('plus')}<span class="account-child-label">${groupAction}</span>`,'child',item.id,
            `class="account-child" aria-label="${groupAction} under ${esc(item.name)}" title="${groupAction} under ${esc(item.name)}" ${state.busy?'disabled':''}`)
          : ''}
        ${ledger?`<span class="account-type" title="${esc(type)}">${esc(type)}</span>`:''}
      </li>`;
    }).join('');
  }

  function updateTree() {
    const rows=document.getElementById('accounts-rows');
    if(!rows) return;
    rows.innerHTML=treeRows();
    drawIcons();
  }

  function optionMarkup() {
    const options=pickerOptions();
    return options.length?options.map(({item,depth},index)=>action(
      `<span class="account-code">${esc(item.code)}</span> ${esc(item.name)}`,'parent',item.id,
      `role="option" aria-selected="${index===state.picker.index}" id="accounts-option-${index}" class="account-option"
      style="--account-indent:${state.picker.query?0:Math.min(depth,12)*12}px"`)).join('')
      : '<p class="p-3 text-slate-600" role="status">No active groups match.</p>';
  }

  function updatePicker() {
    const list=document.getElementById('accounts-options');
    const field=document.getElementById('accounts-parent');
    if(!list||!field) return;
    list.innerHTML=optionMarkup();
    field.removeAttribute('aria-activedescendant');
    if(state.picker.index>=0) {
      const id='accounts-option-'+state.picker.index;
      field.setAttribute('aria-activedescendant',id);
      document.getElementById(id)?.scrollIntoView({block:'nearest'});
    }
  }

  function picker() {
    const parent=state.model.byId.get(state.form[parentKey()]);
    const li=parent ? state.model.path(parent.id).map(item=>item.name).join(' › ') : '';
    if(parentLocked()) {
      return `<div><span class="label">${isGroup()?'Under (Parent Group)':'Under (Group)'}</span>
        <p class="input account-locked">${esc(li|| (state.form.rootKind?'Primary group · no parent':'No group selected'))}</p></div>`;
    }
    return `<div id="accounts-picker" class="relative">
      <label class="label" for="accounts-parent">${isGroup()?'Under (Parent Group)':'Under (Group)'} <span aria-hidden="true">*</span></label>
      <div class="flex gap-1">
        <input class="input" id="accounts-parent" value="${esc(state.picker.open?state.picker.query:parent?.name??'')}"
          role="combobox" aria-autocomplete="list" aria-controls="accounts-options" aria-expanded="${state.picker.open}" aria-required="true"
          placeholder="Type to search account groups…" autocomplete="off">
        ${action(ic('chevron-down'),'picker',null,'class="btn px-2" aria-label="Open group list" title="Open group list"')}
      </div>
      <div id="accounts-options" role="listbox" aria-label="Account groups" class="account-options" ${state.picker.open?'':'hidden'}>${state.picker.open?optionMarkup():''}</div>
      ${li?`<p class="account-path" title="${esc(li)}">${esc(li)}</p>`:''}
    </div>`;
  }

  function ledgerFields() {
    const types=state.data.types;
    return `<div><label class="label" for="accounts-type">Account Type <span aria-hidden="true">*</span></label>
      <div class="flex gap-1">
        <select class="input" id="accounts-type" name="typeId" ${editable()?'required':'disabled'}>
          <option value="">Select type…</option>${types.map(type=>`<option value="${esc(type.id)}" ${type.id===state.form.typeId?'selected':''}>${esc(type.name)}</option>`).join('')}
        </select>
        ${editable()&&can(createType)?action(ic('plus'),'add-type',null,'class="btn px-2" aria-label="Add account type" title="Add account type"'):''}
      </div>
      ${!types.length?`<p class="account-path">${can(createType)?'Use + to create the first account type.':'Ask Finance to add an account type.'}</p>`:''}
    </div>`;
  }

  function editor() {
    const form=state.form, name=current().noun;
    const edit=editable(), canCreate=allows(state.tab,'create');
    const heading=form.rootKind?'System group':form.id?'Modify '+name:'Create '+name;
    if(!form.id&&!canCreate) return `<section class="card account-panel"><header class="account-panel-head"><h2>${name} details</h2></header><p class="p-4 text-slate-600">Select a ${name.toLowerCase()} in the tree to view its details.</p></section>`;
    return `<form class="card account-panel" id="${editorId}">
      <header class="account-panel-head"><div><h2>${heading}</h2>
        <p>${esc(form.id?form.code+' · '+form.name:isGroup()?'New subgroup under an existing group':'New ledger under an account group')}</p></div>
        ${!edit?'<span class="badge">View only</span>':''}
      </header>
      <div class="account-fields">
        ${isGroup()?input('Group Code','code',form.code,16,edit):''}
        ${input(name+' Name','name',form.name,120,edit)}
        ${isGroup()?'':`<div class="account-field-pair">${input('Ledger Code','code',form.code,16,edit)}${ledgerFields()}</div>`}
        ${picker()}
        <label><span class="label">Status</span><select class="input" id="accounts-active" name="active" ${edit?'':'disabled'}>
          <option value="true" ${form.active?'selected':''}>Active</option><option value="false" ${form.active?'':'selected'}>Inactive</option></select></label>
        ${isGroup()?'':`<details class="account-details" ${form.address?'open':''}><summary>Additional info</summary>
          <label><span class="label">Address</span><textarea class="input" id="accounts-address" name="address" rows="2" maxlength="500"
          ${edit?'':'readonly'}>${esc(form.address)}</textarea></label></details>`}
      </div>
      <footer class="account-panel-footer">
        ${canCreate?btn('New '+name,{action:'accounts-new',disabled:state.busy}):''}
        ${form.rootKind?'<span class="text-slate-600">System groups are protected.</span>':''}
        ${edit||state.busy?btn(state.busy?'Saving…':'Save '+name,{primary:true,submit:true,disabled:state.busy||state.loading}):''}
      </footer>
    </form>`;
  }

  function tree() {
    const title=isGroup()?'Groups Tree':'Ledger Tree';
    return `<section class="card account-panel">
      <header class="account-panel-head account-tree-head">
        <div class="flex min-w-0 items-center gap-2"><span class="account-mark">${ic('list-tree')}</span>
        <div><h2>${title}</h2><p>${isGroup()?'Asset · Liability · Income · Expense':'Groups and their ledgers'}</p></div></div>
        <div class="account-tree-actions">
          ${btn('Expand all',{action:'accounts-expand-all',disabled:state.busy})}
          ${btn('Collapse',{action:'accounts-collapse',disabled:state.busy})}
          ${btn('Refresh',{action:'accounts-refresh',disabled:state.busy||state.loading})}
        </div>
      </header>
      <div class="account-tree-tools">
        <label class="account-search">${ic('search')}<span class="sr-only">Search ${title}</span>
          <input id="accounts-search" type="search" value="${esc(state.search)}" autocomplete="off"
          placeholder="${isGroup()?'Search group code or name…':'Search ledger, group or account type…'}"></label>
        ${isGroup()?'':'<span class="account-search-note"><b>Group</b> · Ledger <span>Account type appears at right</span></span>'}
      </div>
      <ul class="account-rows" id="accounts-rows" aria-label="${title}">${treeRows()}</ul>
    </section>`;
  }

  function view() {
    if(!allowed()) return pageHead('Accounts','Finance')+'<p class="alert">Your staff role cannot access Accounts.</p>';
    const labels=Object.entries(tabs).filter(([id])=>allows(id,'view')).map(([id,tab])=>action(
      `${ic(tab.icon)}${tab.name}`,'tab',id,`class="account-tab" aria-current="${id===state.tab?'page':'false'}" ${state.busy?'disabled':''}`)).join('');
    const records=state.data?.[state.tab];
    const active=records?.filter(item=>item.active).length;
    const summary=records?`<span class="badge"><strong>${active}</strong> active · ${records.length-active} inactive</span>`:'';
    const title=pageHead(current().title,isGroup()?'Define the group hierarchy of the chart of accounts.':'Create and modify ledgers under any account group.',summary);
    return `<div class="accounts-workspace">
      <div class="account-strip"><span class="account-strip-label">${ic('book-open-text')}Accounts</span><nav aria-label="Accounts">${labels}</nav></div>
      ${title}
      ${state.error?`<p class="alert mb-3" role="alert">${esc(state.error)}</p>`:''}
      ${state.notice?`<p class="listen mb-3" role="status">${esc(state.notice)}</p>`:''}
      ${!state.data?state.error?btn('Retry',{action:'accounts-refresh',disabled:state.loading}):'<p class="listen" role="status">Loading the chart of accounts…</p>':
        `<div class="account-split">${editor()}${tree()}</div>`}
    </div>`;
  }

  function chooseParent(id) {
    if(!state.model.byId.get(id)?.active||parentLocked()) return;
    state.form[parentKey()]=id;
    state.picker={open:false,query:'',index:-1};
    render();
    focus('accounts-parent');
  }

  function openPicker(query='') {
    if(parentLocked()) return;
    state.picker={open:true,query,index:-1};
    render();
    focus('accounts-parent');
  }

  function keydown(event) {
    if(event.target.id!=='accounts-parent') return;
    if(event.key==='Escape'&&state.picker.open) {
      event.preventDefault();
      event.stopPropagation();
      closePicker();
    } else if(event.key==='ArrowDown'||event.key==='ArrowUp') {
      event.preventDefault();
      if(!state.picker.open) openPicker();
      const count=pickerOptions().length;
      if(!count) return;
      state.picker.index=event.key==='ArrowDown'?Math.min(count-1,state.picker.index+1):Math.max(0,state.picker.index-1);
      updatePicker();
    } else if(event.key==='Enter') {
      event.preventDefault();
      if(!state.picker.open) openPicker();
      else {
        const selected=pickerOptions()[Math.max(0,state.picker.index)];
        if(selected) chooseParent(selected.item.id);
      }
    }
  }

  function closePicker() {
    if(!state.picker.open) return;
    state.picker={open:false,query:'',index:-1};
    render();
  }

  function fieldChanged(field) {
    if(field.id==='accounts-search') {
      state.search=field.value;
      updateTree();
    } else if(field.id==='accounts-parent') {
      if(!state.picker.open) openPicker(field.value);
      else {
        state.picker.query=field.value;
        state.picker.index=-1;
        updatePicker();
      }
    } else if(field.form?.id===editorId && editable() && field.name) {
      state.form[field.name]=field.name==='active'?field.value==='true':field.value;
    }
  }

  async function save(form) {
    if(!editable()||state.loading) return;
    const draft=state.form;
    const data=new FormData(form);
    const body={code:data.get('code'),name:data.get('name'),active:data.get('active')==='true'};
    if(isGroup()&&!draft.id) body.parentId=draft.parentId;
    if(!isGroup()) Object.assign(body,{groupId:draft.groupId,typeId:data.get('typeId'),address:data.get('address')});
    if((isGroup()&&!draft.id&&!body.parentId)||(!isGroup()&&!body.groupId)) {
      state.error='Select an account group in the Under field.';
      render();
      focus('accounts-parent');
      return;
    }
    if(draft.id) body.revision=draft.revision;
    const staff=scope(), tab=state.tab;
    const path='/accounts/'+tab+(draft.id?'/'+draft.id+'/edit':'');
    state.picker.open=false;
    state.busy=true;
    state.notice=state.error='';
    render();
    try {
      const item=await api(path,{body});
      if(staff!==scope()) return;
      const items=state.data[tab];
      const next=items.some(previous=>previous.id===item.id)?items.map(previous=>previous.id===item.id?item:previous):[...items,item];
      setData({...state.data,[tab]:next});
      state.form={...blank(),...item};
      state.search='';
      for(const group of state.model.path(item.parentId??item.groupId)) state.open.add(group.id);
      state.notice=current().noun+(draft.id?' updated.':' created.');
    } catch(error) {
      if(staff===scope()) state.error=safeMessage(error);
    } finally {
      if(staff===scope()) {state.busy=false;render();}
    }
  }

  function addType() {
    if(!editable()||!can(createType)) return;
    closePicker();
    dialog(`<section class="p-5"><h2 id="accounts-type-heading" class="text-lg font-semibold">Add account type</h2>
      <form id="accounts-type-editor" class="mt-4 space-y-3" aria-labelledby="accounts-type-heading">
        <label class="block"><span class="label">Account type name</span><input class="input" name="name" maxlength="40" required autocomplete="off"></label>
        <p role="alert" class="alert" hidden></p><div class="flex justify-end gap-2">
        ${btn('Cancel',{action:'accounts-cancel-type'})}${btn('Add account type',{primary:true,submit:true})}</div></form></section>`);
    modal.querySelector('input')?.focus();
  }

  async function saveType(form) {
    if(!editable()||!can(createType)||form.dataset.busy) return;
    const staff=scope(), draft=state.form, message=form.querySelector('[role=alert]');
    const body={name:new FormData(form).get('name')};
    form.dataset.busy='true';
    for(const button of form.querySelectorAll('button')) button.disabled=true;
    try {
      const type=await api('/accounts/types',{body});
      if(staff!==scope()||state.tab!=='ledgers'||state.form!==draft) return;
      const existing=state.data.types.some(item=>item.id===type.id);
      if(!existing) setData({...state.data,types:[...state.data.types,type].sort((a,b)=>a.name.localeCompare(b.name))});
      state.form.typeId=type.id;
      state.notice='Account type selected.';
      modal.close();
      render();
      focus('accounts-type');
    } catch(error) {
      if(staff!==scope()) return;
      message.hidden=false;
      message.textContent=safeMessage(error);
    } finally {
      delete form.dataset.busy;
      for(const button of form.querySelectorAll('button')) button.disabled=false;
    }
  }

  function handle(name,button) {
    if(state.busy) return;
    const {id}=button.dataset;
    if(name==='tab') {
      if(id!==state.tab&&allows(id,'view')) {
        Object.assign(state,fresh(),{tab:id});
        void load();
      }
      return;
    }
    if(name==='refresh') {void load({reset:true});return;}
    if(!state.model) return;
    if(name==='cancel-type') {modal.close();focus('accounts-type');return;}
    if(name==='add-type') {addType();return;}
    if(name==='picker') {if(state.picker.open) closePicker();else openPicker();return;}
    if(name==='parent') {chooseParent(id);return;}
    state.picker.open=false;
    state.notice='';
    if(name==='toggle') {
      if(state.open.has(id)) state.open.delete(id); else state.open.add(id);
    } else if(name==='expand-all') {
      state.open=new Set(state.model.groups.map(({item})=>item.id));
    } else if(name==='collapse') {
      state.open.clear();
      state.search='';
    } else if(name==='new'||name==='child') {
      if(!allows(state.tab,'create')) return;
      resetForm(id);
    } else if(name==='pick') {
      const item=isGroup()?state.model.byId.get(id):state.data.ledgers.find(row=>row.id===id);
      if(!item) return;
      resetForm();
      state.form={...blank(),...item};
    }
    render();
    if(name==='new'||name==='child') focus('accounts-code');
  }

  return {view,load,handle,fieldChanged,keydown,save,saveType,closePicker,
    reset:()=>{sequence++;state=fresh();}};
}
