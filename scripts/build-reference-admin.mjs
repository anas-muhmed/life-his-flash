import {readFile,writeFile,mkdir} from 'node:fs/promises';
const source=await readFile('reference/LIFE-HIS-Flash (9).html','utf8');
const script=source.match(/<script>\s*"use strict";([\s\S]+?)\/\* ======+\s+Boot/)[1]
  .replace('Ernakulam · Main Campus</div>','${esc(staff.facilityName)}</div>')
  .replace('const active = all.filter((r) => mActive(M, r)).length;', 'const active = centerTotals.enabled;')
  .replace('${all.length - active} inactive', '${centerTotals.all - active} inactive')
  .replace('Showing ${rows.length} of ${all.length}', 'Showing ${rows.length} of ${centerTotals.all}');
const styles=[...source.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(match=>match[1]).join('\n');
await mkdir('web/reference-generated',{recursive:true});
await writeFile('web/reference-generated/admin.js',script+await readFile('web/reference-admin-bridge.js','utf8'));
await writeFile('web/reference-generated/admin.css','@import "tailwindcss" source(none);\n@source "./admin.js";\n'+styles);
