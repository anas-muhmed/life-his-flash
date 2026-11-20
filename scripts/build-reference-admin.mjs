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
