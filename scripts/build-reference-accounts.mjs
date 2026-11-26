import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';

const source=await readFile('reference/LIFE-HIS-Flash (18).html','utf8');
if(createHash('sha256').update(source).digest('hex')!=='281e70aed991e52c4e318e858ac83a4dfec92e22750ef3a22b4691252dd7c082') {
  throw new Error('Unexpected V18 Accounts reference checksum.');
}
function section(from,to,input=source) {
  const start=input.indexOf(from),end=input.indexOf(to,start+from.length);
  if(start<0||end<0) throw new Error('Missing V18 Accounts reference section: '+from);
  return input.slice(start,end);
}
const controls=[
  section('function btn(label,','const cardHead ='),
  section('const INPUT =','const INPUT_SM'),
  section('function select(bind, options,','function seg('),
].join('\n');
let screen=(section('const ACC_MOD =','/* ---------- RBAC wiring ---------- */')+'/* ---------- RBAC wiring ---------- */')
  .replace(section('document.addEventListener("click", (e) => {\n  const t = e.target.dataset', 'ACT.accUpper ='), '');
function replace(from,to,value) { screen=screen.replace(section(from,to,screen),value); }
replace('ACT.accTypeSave =','function accGroupForm()',`ACT.accTypeSave = () => callbacks.addType(S.acc.newType);\n`);
replace('  let g; if (ed)', '/* ---------- Ledger Master ---------- */',`  callbacks.save("groups", F, rec);
};

`);
replace('  let l; if (ed)', '/* ---------- screen ---------- */',`  callbacks.save("ledgers", F, rec);
};

`);
replace('ACT.accExportPdf =','/* --- XLSX',`ACT.accExportPdf = () => callbacks.exportFile("pdf", () => {
  const result=accBuildPdf();
  return {blob:new Blob([result.bytes],{type:"application/pdf"}),name:`+'`LIFE-HIS_Chart-of-Accounts_${accStamp().iso}.pdf`'+`};
});\n\n`);
replace('ACT.accExportXlsx =','/* ---------- RBAC wiring',`ACT.accExportXlsx = () => callbacks.exportFile("xlsx", () => ({
  blob:accBuildXlsx().blob,name:`+'`LIFE-HIS_Ledger-Master_${accStamp().iso}.xlsx`'+`
}));\n`); // terminal anchor is appended below
screen=screen
  .replace(/^ACT.accGoGroups = .*\n/m,'')
  .replace('const ACC_ROOTS = ["AG01", "AG02", "AG03", "AG04"];','const ACC_ROOTS = [];')
  .replace('const ACC_TONE = {','const baseTones = {')
  .replace('const ACC_LINKS','const ACC_TONE={...baseTones};\nconst ACC_LINKS')
  .replace('let guard = 0; while (g && guard++ < 50) { out.unshift(g); g = accG(g.parentId); } return out;',
    'while (g) { out.push(g); g = accG(g.parentId); } return out.reverse();')
  .replaceAll('class="group relative flex h-8','data-kind="Group" data-code="${esc(g.code)}" data-depth="${depth+1}" class="group relative flex h-8')
  .replace('data-node="l-${l.id}"','data-kind="Ledger" data-code="${esc(l.code)}" data-depth="${depth+2}" data-node="l-${l.id}"')
  .replaceAll('class="truncate text-[12.5px] ${root ?', 'class="account-node-name truncate text-[12.5px] ${root ?')
  .replaceAll('class="truncate text-[12.5px] text-slate-700"${', 'class="account-node-name truncate text-[12.5px] text-slate-700"${')
  .replace('class="truncate text-[12.5px] text-slate-700">${accHl(l.name, q)}','class="account-node-name truncate text-[12.5px] text-slate-700">${accHl(l.name, q)}')
  .replace('${accHl(g.name, q)}</span>${t === "l" ?', '${accHl(g.name, q)}</span>${t === "l" ? \'<span class="account-kind rounded bg-slate-100 px-1 text-[10px] text-slate-600">Group</span>\' : ""}${t === "l" ?')
  .replace('font-medium text-slate-600" title="Account type"', 'font-medium text-slate-600 account-type" title="Account type"')
  .replace('${t === "g" ? "Sub-group" : "Ledger"}', '${t === "g" ? "Sub-group" : "Add ledger"}')
  .replaceAll('hidden group-hover:flex','hidden group-hover:flex group-focus-within:flex')
  .replace('title="${t === "g" ? "Add sub-group under" : "Add ledger under"} ${esc(g.name)}"', 'aria-label="${t === "g" ? "Add subgroup under" : "Add ledger under"} ${esc(g.name)}" title="${t === "g" ? "Add sub-group under" : "Add ledger under"} ${esc(g.name)}"')
  .replaceAll('accSubLedgers(g.id).length','accLedgerCount(g.id)')
  .replace('nLed = ed ? accSubLedgers(F.id).length', 'nLed = ed ? accLedgerCount(F.id)')
  .replace('nL = DB.ledgers.length;', 'nL = DB.ledgers.length || [...ledgerCounts.values()].reduce((sum,count)=>sum+count,0);')
  .replace('Math.max(1000, ...DB.ledgers.map((l) => +String(l.code).replace(/\\D/g, "") || 0))','DB.ledgers.reduce((max,l)=>Math.max(max,Number(/^LDG-(\\d{1,12})$/.exec(l.code)?.[1])||0),1000)')
  .replace('while (g) { out.push(g); g = accG(g.parentId); }', 'const seen=new Set(); while (g && !seen.has(g.id)) { seen.add(g.id); out.push(g); g = accG(g.parentId); }')
  .replaceAll('if (!used.has(code)) return code;', 'if (code.length <= 16 && !used.has(code)) return code;')
  .replace('title="Bank A/c ${esc(l.bank)} · ${esc(l.ifsc)}"', 'title="Bank details recorded"')
  .replace('title="GSTIN ${esc(l.gst)}"', 'title="GSTIN recorded"')
  .replace('class="text-[13.5px] font-semibold text-slate-900">${isG ? "Groups Tree"', 'role="heading" aria-level="2" class="text-[13.5px] font-semibold text-slate-900">${isG ? "Groups Tree"')
  .replace('id="acc-${t}q" data-bind', 'type="search" aria-label="${isG?"Search Groups Tree":"Search Ledger Tree"}" id="acc-${t}q" data-bind')
  .replace('id="acc-${t}-under" data-accpick', 'aria-label="${t==="g"?"Under (Parent Group)":"Under (Group)"}" id="acc-${t}-under" data-accpick')
  .replace('id="acc-newtype" data-bind', 'aria-label="Account type name" maxlength="40" id="acc-newtype" data-bind')
  .replace('${E[k]}</div>', '${esc(E[k])}</div>')
  .replace('"LIFE Multispeciality Hospital", 13', 'callbacks.hospitalName(), 13')
  .replace('"Ernakulam, Kerala  ·  GSTIN 32AABCL4410K1Z2  ·  Financial year 2026-27"', 'callbacks.facilityName()')
  .replace('Math.max(0, ...list.map((x) => +x.sort || 0)) + 10', 'Math.min(2147483647, list.reduce((top,item)=>Math.max(top,item.sort||0),0)+10)')
  .replace('const ind = r.depth * 9','const ind = Math.min(r.depth,12) * 9')
  .replace('const guides = (depth) => Array.from({ length: depth }','const guides = (depth) => Array.from({ length: Math.min(depth,12) }')
await mkdir('web/reference-generated',{recursive:true});
await writeFile('web/reference-generated/accounts.js',`// Generated from the V18 reference. Edit the generator or the Accounts adapter.
export function createV18({S,DB,ACT,SCREENS,esc,ic,getPath,setPath,can,render,toast,curUser,callbacks,ledgerCounts,permFor,attrsToData}) {
${controls}
${section('const ACCT_TYPES =','\n')}
const accLedgerCount = id => DB.ledgers.length ? accSubLedgers(id).length :
  [id,...accDesc(id)].reduce((n,key)=>n+(ledgerCounts.get(key)||0),0);
${screen}
return {
  setRoots(groups) {
    ACC_ROOTS.splice(0,ACC_ROOTS.length,...["asset","liability","income","expense"].map(kind=>groups.find(g=>g.rootKind===kind)?.id).filter(Boolean));
    ACC_ROOTS.forEach((id,index)=>{ACC_TONE[id]=baseTones["AG0"+(index+1)];});
  },
  init:accInit, openTo:accOpenTo, reveal:accReveal, download:accDownload, pickOptions:accPickOpts,
};
}
`);
