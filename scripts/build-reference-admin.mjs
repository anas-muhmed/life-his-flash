import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {runInNewContext} from 'node:vm';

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
const script=block[1]
  .replace('const canRoute =','let canRoute =')
  .replace('const admOk =','let admOk =')
  .replace('const all = M ? DB[M.coll] : null;', 'const all = t === groupMaster ? groupMasterPreview.rows : M ? DB[M.coll] : null;')
  .replace('>LIFE Multispeciality Hospital</span>','>${staff.tenantId?esc(staff.hospitalName):"LIFE Multispeciality Hospital"}</span>')
  .replace('Ernakulam · Main Campus</div>','${esc(staff.facilityName)}</div>')
  .replace(/Enterprise-wide: applies to [^.]+\./g,'This facility only.')
  .replace('Enterprise-wide · all branches','Facility scoped')
  .replace('DB.employees.filter((e) => e.status === "Active").length, "id-card"','"HR owned", "id-card"')
  .replace('DB.services.filter((x) => x.active).length, "badge-indian-rupee"','"Finance owned", "badge-indian-rupee"')
  .replace('Enterprise-wide master</b> · applies to all departments and branches of LIFE Multispeciality Hospital','Facility master</b> · applies within the signed-in facility')
  .replace('SC_AREAS.map(([g, a])','availableCenterAreas(v).map(([g, a])')
  .replaceAll('one service center can draw from several stores','store catalog approval pending')
  .replaceAll('a department can draw from several stores','store catalog approval pending');
const styles=[...source.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(match=>match[1]).join('\n');

const v18=await readFile('reference/LIFE-HIS-Flash (18).html','utf8');
if(createHash('sha256').update(v18).digest('hex')!=='281e70aed991e52c4e318e858ac83a4dfec92e22750ef3a22b4691252dd7c082') {
  throw new Error('Unexpected V18 Group Master reference checksum');
}
const groupFixtures=runInNewContext(`(()=>{
  ${segment(v18,'const ACCT_TYPES =','function seedDB()')}
  ${segment(v18,'const GM = (id','  // ---------- Employees')}
  ${segment(v18,'  const ACC = seedAccounts();','  return { v: 20')}
  return {
    groups:groups.filter(group=>group.gtype!==T_BG||!group.parentId),
    services:services.map(({groupId})=>({groupId})),
    acctGroups:ACC.acctGroups.map(({id,parentId,name})=>({id,parentId,name})),
    ledgers:ACC.ledgers.map(({id,groupId,code,name,active})=>({id,groupId,code,name,active}))
  };
})()`,{}, {timeout:1000});
const groupHelpers=['grpPathTxt','accG','accL','accPath','accRootOf','accPathTxt']
  .map(name=>segment(v18,'const '+name+' =','\n')).join('\n');
const groupUi=segment(v18,'const GM_TYPES =','  const rec = { gtype: F.gtype')
  .replace(segment(v18,'function gmTree()','/* ---------- list table (right) ---------- */'),'')
  .replace('grid-template-columns:174px minmax(0,1fr);height:calc(100vh - 318px);min-height:420px">${gmTree()}',
    'grid-template-columns:minmax(0,1fr);height:calc(100vh - 318px);min-height:420px">')
  .replace(/^.*data-act="gmNode".*\n/m,'')
  .replace('ACT.gmGoLedgers = () => { S.modal = null; accInit(); S.acc.tab = ACC_L; go("accounts"); };',
    'ACT.gmGoLedgers = () => location.assign("/#accounts/ledgers");')
  .replace('Ledgers live from ', 'Sample mappings · Open ')
  .replace('if (F.parentId && gmType(gmG(F.parentId)) !== d.v) F.parentId = "";',
    'if (d.v === "Billing Group" || (F.parentId && gmType(gmG(F.parentId)) !== d.v)) F.parentId = "";')
  .replace('<div>${lab("Parent Group")}${gmParentPicker()}</div>',
    '${F.gtype === "Billing Group" ? `<p class="text-[11.5px] font-medium text-slate-600">Billing groups are top-level bill sections.</p>` : `<div>${lab("Parent Group")}${gmParentPicker()}</div>`}')
  .replace('const nInc = gmIncomeLedgers().filter((l) => l.active).length, nDisc = gmDiscLedgers().filter((l) => l.active).length;',
    'const nInc = gmIncomeLedgers().filter((l) => l.active).length;')
  .replace('${nInc} income · ${nDisc} discount ledgers','${nInc} income ledgers')
  .replace('id="gm-${k}" data-bind=', 'id="gm-${k}" aria-label="${label}" data-bind=')
  .replace('GM_ACC.map(([k, l, kind]) => gmLedSelect(k, l, kind))',
    'GM_ACC.filter(([, ,kind]) => kind === "income").map(([k, l, kind]) => gmLedSelect(k, l, kind))')
  .replace('; discount lists discount / concession ledgers. Left blank, a sub-group inherits its parent\'s account.',
    '. A subgroup can inherit an income account from its parent.')
  .replace('Administration · Group Master · applies to all branches','Administration · Group Master · sample data only');
const groupPreview=`function installGroupMasterPreview() {
  const DB=${JSON.stringify(groupFixtures)};
  ${groupHelpers}
  ${groupUi}
    toast("Preview only", "Saving requires the Group Master backend.", "warn");
  };
  return {
    rows:DB.groups,
    view:()=>'<p role="note" class="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] text-amber-900">V18 preview · Sample groups and ledger choices · Saving unavailable</p>'+grpMasterView(),
  };
}`;
await mkdir('web/reference-generated',{recursive:true});
await writeFile('web/reference-generated/admin.js',script+'\n'+groupPreview+'\nconst SA={alerts:()=>0};\n'+await readFile('web/reference-admin-bridge.js','utf8'));
await writeFile('web/reference-generated/admin.css','@import "tailwindcss" source(none);\n@source "./admin.js";\n@source "../administration-views.js";\n'+styles);

const company=source.split('const SA = (() => {')[1];
const brand=segment(source,'const LOGO_MARK =','\nconst NAV =');
const sidebar=segment(source,'function sidebar() {','\nfunction header()')
  .replace('data-act="go" data-to="dashboard"','data-act="go" data-to="superadmin"')
  .replace('const on = S.route === n.id;', 'const on = true;')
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
