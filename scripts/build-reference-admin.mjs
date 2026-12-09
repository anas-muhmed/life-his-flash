import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';

const segment=(text,start,end)=>{
  const begin=text.indexOf(start);
  const finish=text.indexOf(end,begin+start.length);
  if(begin<0 || finish<0) throw new Error('Cannot locate prototype section: '+start);
  return text.slice(begin,finish);
};

const source=await readFile('reference/LIFE-HIS-Flash (12).html','utf8');
const expected='6454e592e11398366f5b0db5d46834cd8745974042727542e2db4b2f8c9da4a2';
if(createHash('sha256').update(source).digest('hex')!==expected) throw new Error('Unexpected v16 reference checksum');
const block=source.match(/<script>\s*"use strict";([\s\S]+?)\/\* ======+\s+Super Admin & Client Licensing/);
if(!block) throw new Error('Cannot locate v16 Administration source');
const featureHeading=segment(block[1],
  '  <div class="mb-3 flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3"><span class="flex h-10',
  '  ${admFeatureBody(t)}');
let script=block[1]
  .replace('const sibs = c.items.filter((x) => x.l !== it.l && admOk(x));',
    'const sibs = c.items.filter((x) => x.l !== it.l && admOk(x) && (t !== serviceMaster || x.l !== tariffGroupMaster));')
  .replace(featureHeading,'  ${t === serviceMaster ? serviceCatalogue.heading() : `'+featureHeading.trimEnd()+'`}\n')
  .replace('const canRoute =','let canRoute =')
  .replace('const admOk =','let admOk =')
  .replace('const all = M ? DB[M.coll] : null;', 'const all = t === serviceMaster ? null : t === groupMaster ? groupMasterView.rows : M ? DB[M.coll] : null;')
  .replace('${M ? `<div class="shrink-0 text-right', '${all ? `<div class="shrink-0 text-right')
  .replace('>LIFE Multispeciality Hospital</span>','>${staff.tenantId?esc(staff.hospitalName):"LIFE Multispeciality Hospital"}</span>')
  .replace('Ernakulam · Main Campus</div>','${esc(staff.facilityName)}</div>')
  .replace(/Enterprise-wide: applies to [^.]+\./g,'This facility only.')
  .replace('Enterprise-wide · all branches','Facility scoped')
  .replace('DB.employees.filter((e) => e.status === "Active").length, "id-card"','"HR owned", "id-card"')
  .replace('Enterprise-wide master</b> · applies to all departments and branches of LIFE Multispeciality Hospital','Facility master</b> · applies within the signed-in facility')
  .replace('SC_AREAS.map(([g, a])','availableCenterAreas(v).map(([g, a])')
  .replaceAll('one service center can draw from several stores','store catalog approval pending')
  .replaceAll('a department can draw from several stores','store catalog approval pending');
const styles=[...source.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(match=>match[1]).join('\n');

const v18=await readFile('reference/LIFE-HIS-Flash (18).html','utf8');
if(createHash('sha256').update(v18).digest('hex')!=='281e70aed991e52c4e318e858ac83a4dfec92e22750ef3a22b4691252dd7c082') {
  throw new Error('Unexpected V18 Group Master reference checksum');
}
const groupUi=segment(v18,'const GM_TYPES =','  const rec = { gtype: F.gtype')
  .replace(segment(v18,'function gmRadioBar()','ACT.gmType ='), `function gmRadioBar() {
  const options = ["All", ...GM_TYPES].map(type => ({
    value: type,
    label: type,
    count: type === "All" ? DB.groups.length : DB.groups.filter(group => gmType(group) === type).length,
  }));
  return categoryFilter({
    label: "Filter by group type", name: "group-type", action: "gmType",
    selected: S.adm.gm.type, options, esc,
  });
}
`)
  .replace('flex flex-wrap items-center gap-3 border-b border-slate-100 px-4 py-2.5">${gmRadioBar()}',
    'border-b border-slate-100 px-4 py-2.5">${gmRadioBar()}')
  .replace('<div class="ml-auto flex items-center gap-2">${searchBox("S.adm.gm.q"',
    '<div class="category-filter-toolbar">${searchBox("S.adm.gm.q"')
  .replace('"Search code, name, path or ledger", "w-64", "gm-q")}${btn(',
    '"Search code, name, path or ledger", "w-64 max-w-full", "gm-q")}<div class="category-filter-actions">${btn(')
  .replace('act: "gmNew" })}</div></div>',
    'act: "gmNew" })}</div></div></div>')
  .replace(segment(v18,'function gmTree()','/* ---------- list table (right) ---------- */'),'')
  .replace('grid-template-columns:174px minmax(0,1fr);height:calc(100vh - 318px);min-height:420px">${gmTree()}',
    'grid-template-columns:minmax(0,1fr);height:calc(100vh - 360px);min-height:420px">')
  .replace(/^.*data-act="gmNode".*\n/m,'')
  .replace('ACT.gmGoLedgers = () => { S.modal = null; accInit(); S.acc.tab = ACC_L; go("accounts"); };',
    'ACT.gmGoLedgers = () => location.assign("/#accounts/ledgers");')
  .replace('DB.ledgers.filter((l) => accRootOf(l.groupId) === "AG03")','DB.ledgers.filter((l) => l.income)')
  .replace('const GM_DISC_RE = /discount|concession|rebate/i;\n','')
  .replace('DB.ledgers.filter((l) => GM_DISC_RE.test(l.name) || accPath(l.groupId).some((g) => GM_DISC_RE.test(g.name)))',
    'DB.ledgers.filter((l) => l.discount)')
  .replace('const p = accPathTxt(l.groupId);','const p = l.path;')
  .replace('const pool = gmLedgerPool(kind).filter((l) => l.active || l.id === F[k]);',
    'const pool = DB.ledgers.filter(l => l.id === F[k] || (l.active && (kind === "income" ? l.income : l.discount)));')
  .replace('const gmLedgerPool = (kind) => (kind === "income" ? gmIncomeLedgers() : gmDiscLedgers());\n','')
  .replace('const svcs = DB.services.filter((s) => s.groupId === F.id).length; ','')
  .replace('; else if (svcs) E.gtype = `${svcs} service(s) use this group — it must stay a Service Group`','')
  .replace('icon: "plus", act: "gmNew"', 'icon: "plus", act: "gmNew", disabled:!canWrite()')
  .replace('act: "gmEdit", size: "xs"', 'act: "gmEdit", size: "xs", disabled:!canWrite()')
  .replace('id="gm-${k}" data-bind=', 'id="gm-${k}" aria-label="${label}" data-bind=')
  .replace('Administration · Group Master · applies to all branches','Administration · Group Master · current facility')
  .replace('let x = g, n = 0; while (x && n++ < 40)', 'let x = g; while (x)')
  .replace('while (g && g.parentId && d < 40)', 'while (g && g.parentId)');
script=script.replace(/const LOGO_MARK = `[^\n]*`;/, 'const LOGO_MARK = logoMark();')
  .replace('LIFE HIS <span class="text-brand">Flash</span>', '${productName}')
  .replace('<aside class="flex h-full shrink-0', '<aside class="zoe-sidebar flex h-full shrink-0')
  .replace('on ? "bg-teal-50 text-teal-800"', 'on ? "zoe-nav-current"')
  .replace('class="flex-1 truncate text-left"', 'class="zoe-nav-label flex-1 text-left"')
  .replace('<header class="', '<header class="zoe-header ')
  .replace('<div class="flex h-screen w-full overflow-hidden">', '<div class="zoe-shell flex h-screen w-full overflow-hidden">');
const groupMaster=`function installGroupMaster({save,canWrite}) {
  let DB={groups:[],ledgers:[]};
  const accL=id=>DB.ledgers.find(ledger=>ledger.id===id);
  const grpPathTxt=(id,sep=" › ")=>{
    const path=[];
    for(let group=gmG(id);group;group=gmG(group.parentId)) path.push(group.name);
    return path.reverse().join(sep);
  };
  ${groupUi}
    if(!canWrite()) return;
    return save(F, {
      gtype:F.gtype,code,name,parentId:F.parentId||null,active:!!F.active,
      opInc:F.opInc||null,ipInc:F.ipInc||null,opDisc:F.opDisc||null,ipDisc:F.ipDisc||null,
    });
  };
  return {
    load(data) { DB=data; },
    afterSave(type) {
      if(S.adm.gm.type!=="All") S.adm.gm.type=type;
      S.adm.gm.q="";
    },
    get rows() { return DB.groups; },
    view:grpMasterView,
  };
}`;
await mkdir('web/reference-generated',{recursive:true});
await writeFile('web/reference-generated/admin.js',script+'\n' + groupMaster + '\nconst SA={alerts:()=>0};\n'+await readFile('web/reference-admin-bridge.js','utf8'));
await writeFile('web/reference-generated/admin.css','@import "tailwindcss" source(none);\n@source "./admin.js";\n@source "../administration-views.js";\n'+styles);

const company=source.split('const SA = (() => {')[1];
const brand=segment(source,'const LOGO_MARK =','\nconst NAV =').replace(/const LOGO_MARK = `[^\n]*`;/, 'const LOGO_MARK = logoMark();');
const sidebar=segment(source,'function sidebar() {','\nfunction header()')
  .replace('data-act="go" data-to="dashboard"','data-act="go" data-to="superadmin"')
  .replace('const on = S.route === n.id;', 'const on = true;')
  .replace('<aside class="flex h-full shrink-0', '<aside class="zoe-sidebar flex h-full shrink-0')
  .replace('on ? "bg-teal-50 text-teal-800"', 'on ? "zoe-nav-current"')
  .replace('class="flex-1 truncate text-left"', 'class="zoe-nav-label flex-1 text-left"')
  .replace('LIFE HIS <span class="text-brand">Flash</span>', '${productName}').replace('Hospital OS</div>', 'Company workspace</div>')
  .replace(/    <div class="\$\{c \? "px-3" : "px-3"\} pt-3">[\s\S]*?<\/div>\n(?=    <nav)/,'')
  .replace('title="Switch user (prototype)"','title="Sign out" aria-label="Sign out"');
const companyHelpers=[
  segment(company,'const esc =','const num ='),
  segment(company,'const ic =','/* ---------- seed ---------- */'),
  segment(company,'const TONE =','const licBadge ='),
  segment(company,'function btn(','const sw ='),
  segment(company,'const INPUT =','function input('),
  segment(company,'const field =','const meter ='),
  segment(company,'const modalWrap =','/* ---------- Add / edit client & branch ---------- */')
    .replace('data-sa="close" aria-label="Close"','type="button" data-sa="close" aria-label="Close"'),
].join('\n');
await writeFile('web/reference-generated/company.js',[brand,sidebar,companyHelpers,
  await readFile('web/company-console.js','utf8')].join('\n'));
await writeFile('web/reference-generated/company.css',
  '@import "tailwindcss" source(none);\n@source "./company.js";\n@theme { --color-ink: #0f172a; }\n'+styles);
