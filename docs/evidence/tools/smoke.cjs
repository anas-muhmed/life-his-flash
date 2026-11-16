const path = require('node:path');
const stagedEvidence = process.env.HIS_AUDIT_OUT || '/tmp/lifehis-mode1-audit';
require('node:fs').mkdirSync(stagedEvidence,{recursive:true});
const { chromium } = require('playwright');
const url = 'http://127.0.0.1:8765/LIFE-HIS-Flash%20(9).html';
const evidence = stagedEvidence;
(async ()=>{
const browser = await chromium.launch({executablePath:process.env.HIS_CHROME || '/usr/bin/google-chrome', headless:true,args:['--no-sandbox']});
try {
const a = await browser.newContext({viewport:{width:1440,height:1000},timezoneId:'Asia/Kolkata',ignoreHTTPSErrors:true});
const page = await a.newPage(), errors = [], blocked=[];
page.on('pageerror',e=>errors.push(e.message));page.on('requestfailed',r=>blocked.push(r.url()));
const result = await page.goto(url,{waitUntil:'load',timeout:35000});
if(result.status()!==200) throw new Error('HTTP '+result.status());
const info = await page.evaluate(()=>({routes:NAV.map(n=>n.id),runtimeHandlers:Object.keys(ACT).length,features:Object.values(FEATURE_TREE).flat().length,roles:DB.roles.map(r=>({id:r.id,name:r.name,all:!!r.all,modules:Object.keys(r.perms??{})})), counts:Object.fromEntries(Object.entries(DB).map(([k,v])=>[k,Array.isArray(v)?v.length:typeof v==='object'&&v!==null?Object.keys(v).length:v])),tailwind:getComputedStyle(document.querySelector('.flex')).display==='flex',lucide:!!window.lucide, sessionExists:!!DB.session.user, nav: NAV.map(n=>[n.id,n.label??n.name])}));
const seed = await page.evaluate(()=>({featureTree:FEATURE_TREE,roles:DB.roles.map(({id,name,all,perms})=>({id,name,all:!!all,perms})),seedKeys:Object.fromEntries(Object.entries(DB).map(([k,vals])=>[k,Array.isArray(vals)?[...new Set(vals.filter(v=>v&&typeof v==='object'&&!Array.isArray(v)).flatMap(v=>Object.keys(v)))]:vals&&typeof vals==='object'?Object.keys(vals):[]]))}));
require('fs').writeFileSync(path.join(stagedEvidence,'seed-shape.json'),JSON.stringify(seed,null,2));
const screens = [];
for(const route of info.routes) {
  const link=page.locator(`[data-act="go"][data-to="${route}"]`).first();
  await link.click({timeout:4000});
  const s=await page.evaluate(r=>({route:r, current:S.route, allowed:canRoute(r), main:!!document.querySelector('[data-scroll=main]')&&document.querySelector('[data-scroll=main]').innerText.trim().length>0, hash:location.hash}),route);
  if(s.current!==route||!s.allowed||!s.main)throw new Error('Route smoke: '+JSON.stringify(s));
  screens.push(s);
  if(['dashboard','op','purchase'].includes(route)) {
    await page.screenshot({path:`${evidence}/v14-${route}.png`,animations:'disabled'});
  }
}
const bindings={
  op:'S.op.tab',ip:'S.ip.tab',workbench:'S.wb.feature',nursing:'S.nw.top',
  'op-billing':'S.opb.feature',pharmacy:'S.ph.feature',purchase:'S.po.feature',admin:'S.adm.tab'
};
const features=[];
for(const [route,module] of info.nav) {
  await page.locator('[data-act="go"][data-to="'+route+'"]').first().click();
  for(const feature of seed.featureTree[module]){
    const binding=bindings[route];
    if(binding){
      await page.locator('button[data-path='+JSON.stringify(binding)+'][data-val='+JSON.stringify(feature)+']').first().click();
      const selected=await page.evaluate(path=>getPath(path),binding);
      if(selected!==feature) throw new Error('Feature selection failed: '+feature);
    } else if(route==='inventory') {
      const home=page.locator('[data-act="invHome"]').first();
      if(await home.count()) await home.click();
      await page.locator('button[data-act="invOpen"][data-f='+JSON.stringify(feature)+']').first().click();
      if(await page.evaluate(()=>S.inv.feature)!==feature) throw new Error('Inventory selection failed: '+feature);
    }
    features.push({route,feature,interaction:binding||route==='inventory'?'feature tab or launcher':'single-feature route'});
  }
}
if(features.length!==info.features)throw new Error('Incomplete feature smoke');
await page.locator('[data-act="go"][data-to="op"]').first().click();
await page.locator('button[data-path="S.op.tab"][data-val="OP Registration"]').first().click();
const before=await page.evaluate(()=>({patientCount:DB.patients.length,billCount:DB.opBills.length}));
await page.locator('[data-bind="S.op.reg.mobile"]').fill('9000000000');
await page.locator('[data-bind="S.op.reg.first"]').fill('ModeOne');
await page.locator('[data-bind="S.op.reg.last"]').fill('Demo');
await page.locator('[data-bind="S.op.reg.age"]').fill('35');
await page.getByRole('button',{name:'Register & generate token',exact:true}).click();
await page.getByText('Patient registered',{exact:true}).waitFor();
const assertions=await page.evaluate(before=>{
  const patient=DB.patients.find(p=>p.name==='ModeOne Demo');
  return {
    registrationAdded:!!patient&&DB.patients.length===before.patientCount+1,
    registrationTokenAdded:!!patient&&DB.queue.some(q=>q.uhid===patient.uhid),
    storageContainsRegistration:!!patient&&JSON.parse(localStorage.getItem(STORE_KEY)).patients.some(p=>p.uhid===patient.uhid),
    registrationDoesNotPostBill:DB.opBills.length===before.billCount
  };
},before);
const persistence=await page.reload({waitUntil:'load',timeout:35000}).then(()=>page.evaluate(()=>{
  const patient=DB.patients.find(p=>p.name==='ModeOne Demo');
  return !!patient&&DB.queue.some(q=>q.uhid===patient.uhid);
}));
const b=await browser.newContext({timezoneId:'Asia/Kolkata',ignoreHTTPSErrors:true});
const second=await b.newPage();
await second.goto(url,{waitUntil:'domcontentloaded',timeout:35000});
const isolated=await second.evaluate(()=>!DB.patients.some(p=>p.name==='ModeOne Demo'));
const output={command:'node docs/evidence/tools/smoke.cjs',http:result.status(),chrome:browser.version(),playwright:require('playwright/package.json').version,timezone:'Asia/Kolkata',viewport:[1440,1000], info, screens, features, assertions:{...assertions,persistsAfterReload:persistence,absentInSecondContext:isolated}, pageErrors:errors,failedRequests:[...new Set(blocked)]};
require('fs').writeFileSync(evidence+'/browser-smoke.json',JSON.stringify(output,null,2)+'\n');
console.log(JSON.stringify({screens:screens.length,features:features.length,assertions:output.assertions,errors,blocked,tailwind:info.tailwind,lucide:info.lucide}));
if(errors.length||!Object.values(output.assertions).every(Boolean)) process.exitCode=1;
} finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
