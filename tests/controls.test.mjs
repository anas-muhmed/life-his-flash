import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chromium } from 'playwright';
import { startLocal } from '../scripts/local-runtime.mjs';

const regPath='/api/v1/patients/registrations';
const form={firstName:'Queue Older',lastName:'Synthetic',mobile:'0000000100',age:32,sex:'Other',
  address:'',category:'General',departmentId:'D02',consultantId:'DR01',visitMode:'Walk-in'};
const modules=[
  'Dashboard','OP Management','IP Management','Doctor Workbench','Nursing','OP Billing','IP Billing',
  'Pharmacy','Laboratory (LIS)','Purchase','Inventory / Stores','Administration',
];
const future=new Set(modules.filter(name=>!['Dashboard','OP Management','Doctor Workbench','OP Billing','Administration'].includes(name)));

test('Chrome acceptance exercises navigation, form controls, safe slips and staff switching', {timeout:120000}, async t=>{
  const run=await startLocal();
  let browser;
  t.after(async()=>{try { await browser?.close(); } finally { await run.stop(); }});
  browser=await chromium.launch({headless:true,executablePath:process.env.HIS_CHROME || '/usr/bin/google-chrome'});
  const context=await browser.newContext({viewport:{width:1440,height:1000},timezoneId:'Asia/Kolkata'});
  const page=await context.newPage();
  page.setDefaultTimeout(5500);
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  const btn=(name)=>page.getByRole('button',{name,exact:true});
  const nav=(name)=>page.getByRole('navigation',{name:'Hospital modules'}).getByRole('link',{name,exact:true});
  const search=page.getByRole('searchbox',{name:'Search patient, UHID or mobile'});
  const field=(name)=>page.getByLabel(name,{exact:true});
  const pressRadio=async(name,value)=>{
    await page.locator('label').filter({has:page.locator('input[type="radio"][name='+JSON.stringify(name)+'][value='+JSON.stringify(value)+']')}).click();
    assert.ok(await page.locator('input[type="radio"][name='+JSON.stringify(name)+'][value='+JSON.stringify(value)+']').isChecked());
  };

  let posts=0;
  page.on('request',request=>{if(request.method()==='POST'&&request.url().endsWith(regPath)) posts++;});
  async function signIn(alias,password){
    await page.bringToFront();
    const login=alias+'@lifehis.test';
    await page.getByRole('heading',{name:'Sign in to Zoe HIS'}).waitFor();
    await field('Staff username or email').fill(login);
    await field('Password').fill(password ?? run.staff[login]);
    await btn('Sign in').click();
    if(password===undefined) await page.getByRole('navigation',{name:'Hospital modules'}).waitFor();
  }
  async function fillRetry(last='Synthetic'){
    await field('Mobile number *').fill('0000000102');
    await field('First name *').fill('Uncertain');
    await field('Last name').fill(last);
    await field('Age *').fill('33');
    await pressRadio('consultantId','DR01');
  }
  async function submitThroughUi(status) {
    const response=page.waitForResponse(r=>r.url().endsWith(regPath)&&r.status()===status);
    await btn('Register & generate token').click();
    return (await response).json();
  }

  await page.goto(run.url+'/#dashboard');
  await signIn('reception.one','incorrect synthetic password');
  await page.getByRole('alert').filter({hasText:'Sign-in failed'}).waitFor();
  await signIn('reception.one');
  await btn('Collapse navigation').press('Enter');
  assert.equal(await btn('Expand navigation').getAttribute('aria-expanded'),'false');
  assert.equal(await btn('Expand navigation').evaluate(el=>el===document.activeElement),true);
  await btn('Expand navigation').click();
  assert.equal(await btn('Collapse navigation').getAttribute('aria-expanded'),'true');

  t.diagnostic('Checking navigation.');
  for(const module of modules){
    await nav(module).click();
    await page.getByRole('heading',{name:module,exact:true,level:1}).waitFor();
    assert.equal(await nav(module).getAttribute('aria-current'),'page');
    if(module==='Doctor Workbench'){
      assert.match(await nav(module).innerText(),/Preview/);
      assert.equal(await page.getByRole('list',{name:'Clinical workspaces'}).getByRole('button').count(),3);
    } else if(future.has(module)){
      assert.match(await nav(module).innerText(),/Later/);
      await page.getByText(/This module is pending/).waitFor();
    }
  }
  await page.getByText('Your staff role cannot view Administration masters.').waitFor();
  await nav('Dashboard').click();
  await btn('Open token queue').click();
  await page.getByRole('heading',{name:'Today’s token queue'}).waitFor();
  await page.locator('#main').getByText('No records found').waitFor();
  assert.equal(await btn('Print token slip').isEnabled(),false);

  for (const name of ['OP Appointments','Walk-In','Doctor Availability']){
    await btn(name).click();
    if(name==='Walk-In') await page.getByText('Walk-In is unavailable in Slice 1 and Slice 2.',{exact:true}).waitFor();
    else await page.getByLabel('Appointment date').waitFor();
    assert.equal(await btn(name).getAttribute('aria-pressed'),'true');
    assert.equal(await btn(name).evaluate(el=>document.activeElement===el),true);
  }
  await btn('OP Registration').click();
  await page.getByRole('heading',{name:'Patient details'}).waitFor();
  await page.locator('#main').getByRole('button',{name:'New registration'}).click();
  assert.equal(await field('Mobile number *').evaluate(el=>document.activeElement===el),true);
  await nav('Dashboard').click();
  await page.locator('#main').getByRole('button',{name:'New registration'}).click();
  await page.locator('aside').getByRole('button',{name:'New registration'}).click();
  assert.equal(await btn('Link ABHA & auto-fill').isEnabled(),false);
  await page.getByText('Unavailable in Slice 1',{exact:true}).waitFor();
  assert.equal(posts,0);

  t.diagnostic('Checking search.');
  await page.keyboard.press('Control+k');
  assert.equal(await search.evaluate(el=>document.activeElement===el),true);
  await search.fill('Ash');
  await page.getByText('Asha Fixture',{exact:true}).waitFor();
  await page.keyboard.press('Escape');
  assert.equal(await search.inputValue(),'');
  await search.fill('Missing Synthetic');
  await page.getByText('No patient matches.',{exact:true}).waitFor();
  await search.fill('LH-00-90001');
  await btn('View patient').click();
  await page.getByRole('dialog',{name:'Asha Fixture'}).waitFor();
  await btn('OP bill').click();
  await page.getByText('Unposted',{exact:true}).waitFor();
  await btn('Back to OP Management').click();

  t.diagnostic('Checking fields.');
  for(const value of ['Female','Male','Other']) await pressRadio('sex',value);
  for(const value of ['General','Senior citizen','Staff','Corporate','BPL / Scheme']) await pressRadio('category',value);
  for(const value of ['Cash','UPI','Card','Pay later']) await pressRadio('payment',value);
  for(const value of ['Walk-in','Teleconsult','Emergency','Appointment']) await pressRadio('visitMode',value);
  for(const value of ['Not recorded','A+','A-','B+','B-','AB+','AB-','O+','O-']) await field('Blood group').selectOption(value);
  await field('Department').selectOption('D01');
  await pressRadio('consultantId','DR02');
  await field('Department').selectOption('D02');
  await pressRadio('consultantId','DR01');
  await pressRadio('consultantId','DR12');
  await field('Address').fill('Synthetic reception lane');
  await field('Date of birth').fill('01/01/1995');
  await field('Mobile number *').fill('0000000101');
  await field('First name *').fill('Queue Newer');
  await field('Last name').fill('Synthetic');
  await field('Age *').fill('31');

  t.diagnostic('Checking registration.');
  const olderResponse=await page.request.post(run.url+regPath,{headers:{'idempotency-key':crypto.randomUUID()},data:form});
  assert.equal(olderResponse.status(),201);
  const older=await olderResponse.json();
  const newer=await submitThroughUi(201);
  await page.getByRole('heading',{name:'Patient registered'}).waitFor();
  assert.deepEqual((await run.admin.query(`SELECT p.sex,p.category,p.blood_group,p.birth_date::text,
    p.address,v.visit_mode FROM his.patients p JOIN his.encounters e ON e.patient_id=p.id
    JOIN his.op_visits v ON v.encounter_id=e.id WHERE p.id=$1`,[newer.patient.id])).rows[0],{
    sex:'Other',category:'BPL / Scheme',blood_group:'O-',birth_date:'1995-01-01',
    address:'Synthetic reception lane',visit_mode:'Appointment',
  });
  await page.getByText(newer.token.code,{exact:true}).first().waitFor();
  await btn('Print token slip').click();
  await page.locator('#print-slip').getByText(newer.token.code,{exact:true}).waitFor();
  await btn('Close').click();
  await btn('Print token').click();
  await page.locator('#print-slip').waitFor();
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#dialog').isVisible(),false);
  await btn('Preview OP Billing').click();
  await page.getByText('Unposted',{exact:true}).waitFor();
  await page.getByText('Selected for handoff · Pay later',{exact:true}).waitFor();
  await btn('Back to OP Management').click();
  await btn('Register another').click();
  assert.equal(await field('First name *').inputValue(),'');
  await fillRetry();
  await pressRadio('consultantId','DR12');
  await run.admin.query("UPDATE his.employees SET active=false WHERE facility_id='MAIN' AND id='DR12'");
  assert.equal((await submitThroughUi(409)).code,'CONSULTANT_UNAVAILABLE');
  await page.locator('#reg-consultant-DR12').waitFor({state:'detached'});
  assert.equal(await field('First name *').inputValue(),'Uncertain');
  assert.equal(await page.locator('#reg-consultant-DR01').isChecked(),false);
  assert.equal(await btn('Register & generate token').isEnabled(),false);
  t.diagnostic('Checking queue.');
  await btn('Token Queue').click();
  await page.getByRole('cell',{name:newer.token.code,exact:true}).waitFor();
  assert.equal(await btn('Print token slip').isEnabled(),false);
  await btn('Token slip for '+older.token.code).click();
  await page.locator('#print-slip').getByText(older.token.code,{exact:true}).waitFor();
  assert.equal(await page.locator('#print-slip').getByText(newer.token.code,{exact:true}).count(),0);
  // Exercise the browser action without spooling to a real printer.
  await page.evaluate(()=>{window.print=()=>{document.body.dataset.printRequested='yes';};});
  await btn('Print').click();
  assert.equal(await page.locator('body').getAttribute('data-print-requested'),'yes');
  const pdf=await page.pdf({format:'A4'});
  const extraction=spawnSync('pdftotext',['-','-'],{input:pdf,encoding:'utf8'});
  if (extraction.error?.code==='ENOENT') t.diagnostic('PDF text assertion needs optional pdftotext.');
  else {
    assert.equal(extraction.status,0);
    assert.match(extraction.stdout,/Queue Older Synthetic/);
    assert.doesNotMatch(extraction.stdout,/Queue Newer Synthetic|Administration|Sign out/);
    t.diagnostic('Chrome print PDF contained only the chosen synthetic slip.');
  }
  await btn('Close').click();
  let holdQueue;
  const queueIntercepted=new Promise(resolve=>{
    holdQueue=resolve;
  });
  await page.route('**/api/v1/op/queue',route=>holdQueue(route),{times:1});
  await nav('Dashboard').click();
  const queueRequest=await queueIntercepted;
  await btn('Token slip for '+older.token.code).click();
  const refreshed=page.waitForResponse(response=>response.url().endsWith('/api/v1/op/queue')&&response.ok());
  await queueRequest.continue();
  await refreshed;
  await page.getByRole('dialog',{name:'Token slip preview'}).waitFor();
  await page.locator('#print-slip').getByText(older.token.code,{exact:true}).waitFor();
  await btn('Close').click();
  await nav('OP Management').click();
  await btn('OP Registration').click();
  await fillRetry();
  t.diagnostic('Checking switching.');
  const sibling=await context.newPage();
  await sibling.goto(run.url+'/#op');
  await sibling.getByRole('heading',{name:'Patient details'}).waitFor();
  await page.bringToFront();

  let lost;
  await page.route('**'+regPath,async intercepted=>{
    const fixed=await intercepted.fetch();
    lost=await fixed.json();
    assert.equal(fixed.status(),201);
    await intercepted.abort('failed');
  },{times:1});
  await btn('Register & generate token').click();
  await page.getByText(/The server could not be reached/).waitFor();
  await btn('Sign out').click();
  await sibling.getByRole('heading',{name:'Sign in to Zoe HIS'}).waitFor();
  await sibling.getByText(/session changed in another tab/).waitFor();
  await sibling.close();
  await signIn('branch.reception');
  await search.fill(older.patient.uhid);
  await page.getByText('No patient matches.',{exact:true}).waitFor();
  assert.equal(await page.getByText(/previous submit may have completed/).count(),0);
  const stale=await page.request.post(run.url+regPath,{
    headers:{'idempotency-key':crypto.randomUUID(),'x-his-staff-context':'MAIN/REC01'},data:form,
  });
  assert.equal(stale.status(),409);
  assert.equal((await stale.json()).code,'SESSION_CHANGED');
  assert.equal((await run.admin.query(
    "SELECT count(*)::int AS n FROM his.patients WHERE facility_id='BRANCH' AND mobile=$1",[form.mobile],
  )).rows[0].n,0);

  await btn('Sign out').click();
  await signIn('reception.one');
  await page.getByText(/previous submit may have completed/).waitFor();
  t.diagnostic('Checking retry-conflict.');
  await fillRetry('Changed');
  const conflict=await submitThroughUi(409);
  assert.equal(conflict.code,'IDEMPOTENCY_CONFLICT');
  page.once('dialog',d=>d.dismiss());
  await btn('Start a different submission').click();
  await btn('Start a different submission').waitFor();
  await fillRetry();
  const replay=await submitThroughUi(200);
  assert.deepEqual(replay,lost);
  assert.equal((await run.admin.query("SELECT count(*)::int AS n FROM his.patients WHERE mobile='0000000102'")).rows[0].n,1);

  await btn('Register another').click();
  await fillRetry('Separate');
  await field('Mobile number *').fill('0000000103');
  await page.route('**'+regPath,async intercepted=>{
    assert.equal((await intercepted.fetch()).status(),201);
    await intercepted.abort('failed');
  },{times:1});
  await btn('Register & generate token').click();
  await page.getByText(/The server could not be reached/).waitFor();
  await field('Last name').fill('New submission');
  assert.equal((await submitThroughUi(409)).code,'IDEMPOTENCY_CONFLICT');
  page.once('dialog',d=>d.accept());
  await btn('Start a different submission').click();
  assert.equal((await submitThroughUi(201)).patient.name,'Uncertain New submission');

  await btn('Sign out').click();
  t.diagnostic('Checking observer.');
  await signIn('queue.viewer');
  assert.equal(await btn('OP Registration').isEnabled(),false);
  assert.equal(await search.count(),0);
  await btn('Token slip for '+older.token.code).click();
  await page.locator('#print-slip').getByText(older.token.code,{exact:true}).waitFor();
  await btn('Close').click();
  await btn('Sign out').click();
  await signIn('master.viewer');
  await nav('Administration').click();
  for(const name of ['Departments','Consultants','Service & tariff master','Role assignments']){
    await page.getByRole('heading',{level:2,name,exact:true}).waitFor();
  }
  assert.equal(await page.locator('#main button').count(),0);
  assert.deepEqual(errors,[]);
  t.diagnostic('All 12 route labels, OP feature tabs, field options, guarded handoffs, row slip print, same-tab account switch, second-tab invalidation and stale-cookie rejection exercised.');
});
