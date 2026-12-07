import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
const stage=process.argv[2]; if(!['before','after'].includes(stage)) throw new Error('Use before or after');
const folder=resolve('docs/evidence/prototype-reconciliation');await mkdir(folder,{recursive:true});
const password=(await readFile('.finance-preview/demo-password','utf8')).trim();
const browser=await chromium.launch({headless:true,executablePath:'/usr/bin/google-chrome'});
try {
 for(const width of [1649,1024]) {
  const context=await browser.newContext({viewport:{width,height:width===1649?929:768}});
  const page=await context.newPage();
  if(stage==='before') {await page.goto(new URL('../reference/LIFE-HIS-Flash (18).html#dashboard',import.meta.url).href);await page.screenshot({path:`${folder}/prototype-dashboard-${width}.png`,fullPage:true});}
  await page.goto('http://127.0.0.1:4183/#dashboard');
  await page.getByLabel('Staff username or email').fill('it-admin');await page.getByLabel('Password',{exact:true}).fill(password);await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await page.locator('[data-dashboard-metric]').first().waitFor();
  if(stage==='after') {
   const response=await page.request.get('http://127.0.0.1:4183/api/v1/dashboard/summary');assert.equal(response.status(),200);const data=await response.json();
   for(const [label,value] of [['OP visits',data.visits],['Waiting now',data.waiting],['Appointments today',data.appointments],['Completed tokens',data.completed]])assert.equal(await page.locator(`[data-dashboard-metric="${label}"]`).textContent(),String(value));
   const refreshed=page.waitForResponse(r=>r.url().endsWith('/dashboard/summary'));await page.getByRole('button',{name:'Refresh',exact:true}).click();assert.equal((await refreshed).status(),200);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  }
  await page.screenshot({path:`${folder}/${stage}-dashboard-${width}.png`,fullPage:true});
  const metrics=await page.locator('[data-dashboard-metric]').evaluateAll(elements=>elements.map(el=>({label:el.dataset.dashboardMetric,value:el.textContent})));
  await writeFile(`${folder}/${stage}-metrics-${width}.json`,JSON.stringify(metrics,null,2));
  if(stage==='after'&&width===1649) {
   await page.goto('http://127.0.0.1:4183/reference-admin.html?master=Group+Master#admin');await page.getByRole('button',{name:'Edit Demo A Laboratory Services',exact:true}).waitFor();
   assert.equal(await page.getByRole('tree',{name:'Group hierarchy'}).count(),0);
   await page.screenshot({path:`${folder}/after-administration-groups.png`,fullPage:true});
   await page.goto('http://127.0.0.1:4183/#accounts/ledgers');await page.getByRole('heading',{name:/Ledger Master/}).waitFor();
   const type=page.getByLabel('Account Type',{exact:true});await type.waitFor();assert.equal(await type.locator('option').count(),39);
   await page.screenshot({path:`${folder}/after-ledgers.png`,fullPage:true});
  }
  await context.close();
 }
 // Separate browser context for Hospital B; no shared cookie/session.
 const context=await browser.newContext({viewport:{width:1649,height:929}}),page=await context.newPage();
 await page.goto('http://127.0.0.1:4183/#dashboard');await page.getByLabel('Staff username or email').fill('it-admin-b');await page.getByLabel('Password',{exact:true}).fill(password);await page.getByRole('button',{name:'Sign in',exact:true}).click();await page.locator('[data-dashboard-metric]').first().waitFor();
 await page.screenshot({path:`${folder}/${stage}-hospital-b.png`,fullPage:true});
 await context.close();
 console.log('Screenshots and UI metrics captured: '+stage);
} finally {await browser.close();}
