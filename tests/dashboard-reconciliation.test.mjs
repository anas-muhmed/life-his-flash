import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {chromium} from 'playwright';
import {startLocal,signIn} from '../scripts/local-runtime.mjs';

test('Dashboard renders a genuine empty facility then reconciles a persisted OP visit', {timeout:90_000},async t=>{
 const run=await startLocal();let browser;
 t.after(async()=>{try{await browser?.close();}finally{await run.stop();}});
 browser=await chromium.launch({headless:true,executablePath:process.env.HIS_CHROME||'/usr/bin/google-chrome'});
 const page=await browser.newPage({viewport:{width:1024,height:768}});
 await page.goto(run.url+'/#dashboard');
 await page.getByLabel('Staff username or email').fill('it.admin@lifehis.test');
 await page.getByLabel('Password',{exact:true}).fill(run.staff['it.admin@lifehis.test']);
 await page.getByRole('button',{name:'Sign in',exact:true}).click();
 await page.getByText('No OP visits recorded today.',{exact:true}).waitFor();
 assert.equal(await page.locator('[data-dashboard-metric="OP visits"]').textContent(),'0');
 const cookie=await signIn(run.url,run.staff,'reception.one');
 const saved=await run.app.inject({method:'POST',url:'/api/v1/patients/registrations',headers:{cookie,'idempotency-key':randomUUID()},payload:{firstName:'Demo',lastName:'Dashboard',mobile:'0000055011',age:30,sex:'Other',address:'Synthetic',category:'General',departmentId:'D02',consultantId:'DR01',visitMode:'Walk-in'}});
 assert.equal(saved.statusCode,201,saved.body);
 const refreshed=page.waitForResponse(r=>r.url().endsWith('/dashboard/summary'));
 await page.getByRole('button',{name:'Refresh',exact:true}).click();const summary=await (await refreshed).json();
 await page.getByText('Department-wise patient flow',{exact:true}).waitFor();
 await page.waitForFunction(()=>document.querySelector('[data-dashboard-metric="OP visits"]')?.textContent==='1');
 assert.equal(summary.visits,1);assert.equal(summary.departments.reduce((n,d)=>n+d.visits,0),1);
 assert.equal(await page.getByText('No OP visits recorded today.',{exact:true}).count(),0);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
});
