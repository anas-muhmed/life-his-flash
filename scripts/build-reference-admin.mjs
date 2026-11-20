import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';

const source=await readFile('reference/LIFE-HIS-Flash (12).html','utf8');
const expected='6454e592e11398366f5b0db5d46834cd8745974042727542e2db4b2f8c9da4a2';
if(createHash('sha256').update(source).digest('hex')!==expected) throw new Error('Unexpected v16 reference checksum');
const block=source.match(/<script>\s*"use strict";([\s\S]+?)\/\* ======+\s+Super Admin & Client Licensing/);
if(!block) throw new Error('Cannot locate v16 Administration source');
const script=block[1]
  .replace('const canRoute =','let canRoute =')
  .replace('const admOk =','let admOk =')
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
await mkdir('web/reference-generated',{recursive:true});
await writeFile('web/reference-generated/admin.js',script+'\nconst SA={alerts:()=>0};\n'+await readFile('web/reference-admin-bridge.js','utf8'));
await writeFile('web/reference-generated/admin.css','@import "tailwindcss" source(none);\n@source "./admin.js";\n@source "../administration-views.js";\n'+styles);

const company=source.split('const SA = (() => {')[1];
const segment=(text,start,end)=>{
  const begin=text.indexOf(start);
  const finish=text.indexOf(end,begin+start.length);
  if(begin<0 || finish<0) throw new Error('Cannot locate the v16 company console: '+start);
  return text.slice(begin,finish);
};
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
const companyScreen=segment(company,'  const TABS =','  ACT.nav =')
  .replace('R === "payments" ? paymentsScreen() : R === "activity" ? activityScreen() : clientsScreen()','R === "activity" ? activityScreen() : clientsScreen()')
  .replace('Provision hospitals & branches, control licences and access · as of ${fmt(T0)}','Provision hospitals and control access · as of ${fmt(T0)}')
  .replace('title="No access"','title="Pending · outside onboarding scope" aria-disabled="true"')
  .replace('act: "askReset"','disabled: true, attrs: \'title="Pending · outside onboarding scope"\'')
  .replace('mb-3 flex shrink-0 items-center gap-3','mb-3 flex shrink-0 flex-wrap items-center gap-3');
await writeFile('web/reference-generated/company.js',[brand,sidebar,companyHelpers,companyScreen,
  await readFile('web/company-console.js','utf8')].join('\n'));
await writeFile('web/reference-generated/company.css',
  '@import "tailwindcss" source(none);\n@source "./company.js";\n@theme { --color-ink: #0f172a; }\n'+styles);
