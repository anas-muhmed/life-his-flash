import { api } from './http.js';
import { esc, ic as uiIcon, shortcutList } from './ui.js';
import { createV18 } from './reference-generated/accounts.js';
import './accounts.css';

const group='Account Group Master';
const ledger='Ledger Master';
const masters=[
  { id:'groups', feature:group, label:'Group Master', icon:'folder-tree', href:'#accounts/groups' },
  { id:'ledgers', feature:ledger, label:'Ledger Master', icon:'notebook-tabs', href:'#accounts/ledgers' },
];
export const isAccountsMasterRoute=route=>masters.some(master=>master.href==='#'+route);
const perms={[group]:'finance.account-groups',[ledger]:'finance.ledgers'};
const typeWrite='finance.account-types.create';
const fields={
  'acc-g-code':'Group Code','acc-g-name':'Group Name','acc-g-sort':'Report Sort Order',
  'acc-l-code':'Ledger Code','acc-l-name':'Ledger Name','acc-l-sort':'Report Sort Order',
  'acc-l-pan':'PAN Number','acc-l-gst':'GST Number','acc-l-bank':'Bank Account Number',
  'acc-l-ifsc':'IFSC Code','acc-l-address':'Address','s-S-acc-lf-type':'Account Type',
};
const savePermissions={accSaveG:group,accSaveL:ledger};
const editorActions=new Set(['accSaveG','accSaveL','accPickOpen','accPickSel','accTypeAdd','accTypeSave','set']);
const empty=()=>({groups:[],acctGroups:[],ledgers:[],acctTypes:[]});

export function createAccounts({render,can,scope,safeMessage,navigate}) {
  const S={},DB=empty(),ACT={},SCREENS={},ledgerCounts=new Map();
  let page=null,loading=false,busy=false,ready=false,notice=null,sequence=0,types=new Map();
  const canScreen=(feature,action='View')=>can(perms[feature]+'.'+action.toLowerCase());
  const canEdit=feature=>canScreen(feature,(feature===group?S.acc.gf:S.acc.lf)?.id?'Edit':'Create');
  const pathKeys=path=>path.split('.').slice(1);
  const getPath=path=>pathKeys(path).reduce((value,key)=>value?.[key],S);
  const setPath=(path,value)=>{
    if(!/^S\.acc\.(?:[gl][qf]|newType|pick\.q)(?:\.[a-zA-Z]+)?$/.test(path)) return;
    const keys=pathKeys(path),key=keys.pop();
    keys.reduce((value,k)=>value[k],S)[key]=value;
  };
  const ic=(name,cls)=>`<i data-lucide="${name}" class="${cls??''}" aria-hidden="true"></i>`;
  function paint() {
    const positions=[...document.querySelectorAll('[data-accounts-root] [data-scroll]')]
      .map(el=>[el.dataset.scroll,el.scrollTop,el.scrollLeft]);
    const input=document.activeElement;
    const selection=typeof input?.selectionStart==='number'?[input.selectionStart,input.selectionEnd]:null;
    render();
    for(const [key,top,left] of positions) {
      document.querySelector(`[data-accounts-root] [data-scroll="${key}"]`)?.scrollTo(left,top);
    }
    if(selection) document.getElementById(input.id)?.setSelectionRange?.(...selection);
  }
  function toast(title, detail='', tone='ok') {
    notice={title,detail,tone};
    paint();
  }
  const reference=createV18({S,DB,ACT,SCREENS,esc,ic,getPath,setPath,
    can:(_module,feature,action)=>canScreen(feature,action),render:paint,toast,
    curUser:()=>({name:scope()?.displayName??''}),
    callbacks:{save,addType,exportFile,hospitalName:()=>scope()?.hospitalName??'',facilityName:()=>scope()?.facilityName??''},
    ledgerCounts,permFor:undefined,attrsToData:undefined});
  const initial=structuredClone(S.acc);

  function setPage(id) {
    const next=masters.find(master=>master.id===id)??null;
    if(page===next) return;
    page=next;
    sequence++;
    loading=ready=false;
    notice=null;
    Object.assign(S.acc.pick,{open:null,q:'',hi:0});
    S.acc.newType=null;
  }

  async function load() {
    if(!page||!scope()||busy||loading||!canScreen(page.feature)) return;
    const staff=scope(),request=++sequence,tab=page.feature;
    S.acc.tab=tab;
    loading=true;
    paint();
    try {
      const data=await api('/accounts/'+(tab===group?'groups':'ledgers'));
      if(staff!==scope()||request!==sequence) return;
      DB.acctGroups=data.groups;
      ledgerCounts.clear();
      for(const row of data.ledgerCounts??[]) ledgerCounts.set(row.groupId,row.count);
      types=new Map((data.types??[]).map(type=>[type.name,type.id]));
      DB.acctTypes=[...types.keys()];
      DB.ledgers=(data.ledgers??[]).map(row=>({...row,type:DB.acctTypes.find(name=>types.get(name)===row.typeId)??''}));
      reference.setRoots(DB.acctGroups);
      reference.init();
      if(tab===ledger&&!S.acc.lf.id&&!S.acc.lf.name) ACT.accNewL();
      ready=true;
    } catch(error) {
      if(staff===scope()&&request===sequence) notice={title:safeMessage(error),tone:'warn'};
    } finally {
      if(staff===scope()&&request===sequence) { loading=false; paint(); }
    }
  }

  async function execute(operation) {
    if(busy||loading) return;
    const staff=scope(),request=sequence;
    busy=true;
    notice=null;
    paint();
    try {
      const done=await operation();
      if(scope()===staff) done();
    } catch(error) {
      if(scope()===staff) notice={title:safeMessage(error),tone:'warn'};
    } finally {
      if(scope()===staff) {
        busy=false;
        if(request===sequence) paint();
        else {
          notice=null;
          void load();
        }
      }
    }
  }

  function save(kind,form,record) {
    const isGroup=kind==='groups', feature=isGroup?group:ledger;
    if(!canEdit(feature)) return;
    const {type,...fields}=record;
    const body=isGroup?fields:{...fields,typeId:types.get(type)};
    if(form.id) body.revision=form.revision;
    return execute(async()=>{
      const item=await api('/accounts/'+kind+(form.id?'/'+form.id+'/edit':''),{body});
      return ()=>{
        const items=isGroup?DB.acctGroups:DB.ledgers;
        const index=items.findIndex(row=>row.id===item.id);
        const saved=isGroup?item:{...item,type};
        if(index<0) items.push(saved); else items[index]=saved;
        if(isGroup) Object.assign(S.acc,{gf:{...saved},gSel:item.id,gq:'',gAuto:'',gErr:{}});
        else Object.assign(S.acc,{lf:{...saved},lSel:item.id,lq:'',lAuto:'',lErr:{}});
        reference.openTo(isGroup?S.acc.gOpen:S.acc.lOpen,isGroup?item.parentId:item.groupId);
        reference.reveal((isGroup?'g-':'l-')+item.id);
        notice={title:(isGroup?'Group':'Ledger')+(form.id?' updated.':' created.')};
      };
    });
  }

  function addType(raw) {
    if(!can(typeWrite)||!canEdit(ledger)) return;
    const name=String(raw??'').trim().replace(/\s+/g,' ');
    if(!name||name.length>40) return toast('Enter an account type name of up to 40 characters.','','warn');
    return execute(async()=>{
      const type=await api('/accounts/types',{body:{name}});
      return ()=>{
        types.set(type.name,type.id);
        DB.acctTypes=[...types.keys()].sort((a,b)=>a.localeCompare(b));
        S.acc.lf.type=type.name;
        S.acc.newType=null;
        notice={title:'Account type selected.'};
      };
    });
  }

  function exportFile(format,build) {
    if(!canScreen(ledger)||S.acc.tab!==ledger) return;
    return execute(async()=>{
      const file=build();
      await api('/accounts/exports',{body:{format}});
      return ()=>{
        reference.download(file.blob,file.name);
        notice={title:format==='pdf'?'PDF downloaded.':'Excel workbook downloaded.'};
      };
    });
  }

  function click(event) {
    const el=event.target.closest('[data-act],[data-accpick]');
    if(!el?.closest('[data-accounts-root]')) {
      if(S.acc.pick.open&&!event.target.closest('[data-accpickbox]')) ACT.accPickClose();
      return false;
    }
    const d=el.dataset;
    if(d.accpick) {
      if(!busy&&!loading&&!S.acc.pick.open&&canEdit(S.acc.tab)) ACT.accPickOpen({t:d.accpick});
      return true;
    }
    event.preventDefault();
    if(d.act==='reload') { void load(); return true; }
    if(busy||loading) return true;
    if(d.act==='accTab') {
      const master=masters.find(item=>item.feature===d.val);
      if(master&&master!==page&&canScreen(master.feature)) navigate(master.href.slice(1));
      return true;
    }
    if(d.act==='denied') {toast('Your staff role does not have this permission.','','warn');return true;}
    const feature=savePermissions[d.act]??S.acc.tab;
    if(editorActions.has(d.act)&&!(d.act==='set'&&['S.acc.gq','S.acc.lq'].includes(d.path))&&!canEdit(feature)) return true;
    if((d.act==='accNewChild'||d.act==='accNewG')&&!canScreen(group,'Create')) return true;
    if((d.act==='accNewLedgerIn'||d.act==='accNewL')&&!canScreen(ledger,'Create')) return true;
    if(d.act.startsWith('accType')&&!can(typeWrite)) return true;
    if(d.act==='set') {
      setPath(d.path,d.val==='true'?true:d.val==='false'?false:d.val);
      paint();
    } else void ACT[d.act]?.(d,el);
    return true;
  }

  function fieldChanged(el,eventType) {
    if(!el.closest('[data-accounts-root]')||!el.dataset.bind||busy||loading) return;
    if(eventType==='input'&&(el.type==='checkbox'||el.tagName==='SELECT')) return;
    if(eventType==='change'&&el.type!=='checkbox'&&el.tagName!=='SELECT') return;
    const bind=el.dataset.bind;
    if(!['S.acc.gq','S.acc.lq'].includes(bind)&&!canEdit(S.acc.tab)) return;
    setPath(bind,el.type==='checkbox'?el.checked:el.value);
    if(el.dataset.after) ACT[el.dataset.after]?.(el.dataset,el);
    paint();
  }

  function keydown(event) {
    const el=event.target;
    if(!el.closest('[data-accounts-root]')||busy||loading) return;
    const {accpick,enter}=el.dataset;
    if(accpick&&['ArrowDown','ArrowUp','Escape'].includes(event.key)) {
      event.preventDefault();
      if(event.key==='Escape') return void ACT.accPickClose();
      if(!S.acc.pick.open) return void ACT.accPickOpen({t:accpick});
      const max=reference.pickOptions(accpick).filter(({g})=>(g.code+' '+g.name).toLowerCase().includes(S.acc.pick.q.trim().toLowerCase())).length-1;
      S.acc.pick.hi=Math.max(0,Math.min(max,S.acc.pick.hi+(event.key==='ArrowDown'?1:-1)));
      paint();
    } else if(enter&&event.key==='Enter') {
      event.preventDefault();
      if(!editorActions.has(enter)||canEdit(S.acc.tab)) ACT[enter]?.(el.dataset,el);
    } else if(el.id==='acc-newtype'&&event.key==='Escape') ACT.accTypeCancel();
  }

  function decorate() {
    const root=document.querySelector('[data-accounts-root]');
    if(!root) return;
    for(const input of root.querySelectorAll('input,select,textarea')) {
      if(fields[input.id]) input.setAttribute('aria-label',fields[input.id]);
      if(!input.matches('[type="search"]')&&(busy||loading||!canEdit(S.acc.tab))) input.disabled=true;
    }
    for(const button of root.querySelectorAll('button[data-act]')) {
      const name=button.dataset.act;
      if(busy||loading||(editorActions.has(name)&&!canEdit(S.acc.tab)&&button.dataset.val!=='')||
          (name.startsWith('accType')&&!can(typeWrite))) button.disabled=true;
    }
  }

  function view() {
    const allowed=masters.filter(master=>canScreen(master.feature));
    if(!page) return '<h1 class="mb-5 text-xl font-semibold">Accounts</h1>'+
      (allowed.length?shortcutList('Account masters',allowed):'<p class="alert" role="alert">Your staff role cannot access Accounts.</p>');
    const back=`<a href="#accounts" class="mb-3 inline-flex items-center gap-1.5 rounded-md px-1 py-1 font-medium text-brand hover:underline focus-visible:outline-2 focus-visible:outline-teal-700">${uiIcon('chevron-left')}Back to Accounts</a>`;
    if(!allowed.includes(page)) return back+'<p class="alert" role="alert">Your staff role cannot access this master.</p>';
    const feedback=notice?`<div class="${notice.tone==='warn'?'alert':'listen'} mb-3" role="${notice.tone==='warn'?'alert':'status'}"><strong>${esc(notice.title)}</strong> ${esc(notice.detail)}</div>`:'';
    return back+`<section data-accounts-root>${feedback}${ready?SCREENS.accounts():
      (loading||!notice)?'<p role="status">Loading Accounts…</p>':'<button type="button" class="btn" data-act="reload">Retry</button>'}</section>`;
  }

  function reset() {
    sequence++;
    page=null;
    loading=busy=ready=false;
    notice=null;
    Object.assign(DB,empty());
    ledgerCounts.clear();
    types.clear();
    S.acc=structuredClone(initial);
  }
  return {view,setPage,load,reset,click,fieldChanged,keydown,decorate};
}
