import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import test from 'node:test';
import { chromium } from 'playwright';
import { makeApp } from '../dist/server/app.js';
import { fixture,startLab } from '../scripts/saas-pilot/lab.mjs';
import { prepareControl,publishFixture,startCompanyWorker } from '../scripts/company/control.mjs';
import { managedProvisioner } from '../scripts/company/provision.mjs';

const base='/api/v1', company=base+'/superadmin';
const random=()=>randomBytes(24).toString('base64url');
const cookie=response=>response.headers['set-cookie'].split(';')[0];
const proof=process.env.HIS_COMPANY_EVIDENCE_DIR;
const initial={
  name:'Hospital Cedar Synthetic',code:'CEDAR-C',address:'Synthetic test address',siteName:'Cedar Main Campus',location:'Synthetic City',
  contactName:'Cedar Admin',contactRole:'IT Administrator',phone:'0000000170',
  adminLogin:'admin@cedar.test',adminPassword:random(),receptionLogin:'reception@cedar.test',receptionPassword:random(),
};
const shared='e0000000-0000-4000-8000-000000000001';

test('Company operator onboards a third hospital through v16 and the private worker', {timeout:360000},async t=>{
  const directory=await mkdtemp(join(tmpdir(),'lifehis-company-integration-'));
  const credentials={login:'operator@company.test',password:random(),runtime:random()};
  const tenancy={customers:[],memberships:{},signingKey:randomBytes(32),maxPools:3,connectionsPerPool:2};
  const [a,b]=['a','b'].map(fixture);
  let lab,app,worker,browser,config,hospitalStaffCookie,cedarReceptionCookie;
  async function stop() {
    await browser?.close();
    browser=null;
    try {await app?.close();app=null;}
    finally {
      try {await worker?.stop();worker=null;}
      finally {await lab?.stop();lab=null;}
    }
  }
  t.after(async()=>{try {await stop();} finally {await rm(directory,{recursive:true,force:true});}});
  async function boot() {
    lab=await startLab({directory});
    config=await prepareControl(lab,credentials);
    for(const customer of [a,b]) await publishFixture(lab,customer,credentials.login);
    app=await makeApp({tenancy,company:config,staticPath:resolve('web/dist'),logger:false,
      localDemoAliases:{staff:{'it-admin':'it.admin@a.pilot.test'},company:{'super-admin':credentials.login}}});
    return app.listen({host:'127.0.0.1',port:0});
  }
  const url=await boot();
  const call=(path,auth,method='GET',payload,headers={})=>app.inject({method,url:path,payload,headers:{...(auth?{cookie:auth}:{}),...headers}});
  const staffLogin=(login,password)=>call(base+'/auth/sign-in',null,'POST',{login,password});
  const fixtureLogin=(who,role)=>staffLogin(role+'@'+who.slug+'.pilot.test',who.staffPasswords[role+'@lifehis.test']);
  const operator=await call(company+'/auth/sign-in',null,'POST',{login:'super-admin',password:credentials.password});
  assert.equal(operator.statusCode,200);
  assert.match(operator.headers['set-cookie'],/lifehis_company=.*HttpOnly.*SameSite=Strict/i);
  const operatorCookie=cookie(operator);

  await t.test('readiness depends on the company directory and exposes only status',async()=>{
    const ready=await call('/ready');
    assert.equal(ready.statusCode,200);
    assert.deepEqual(ready.json(),{status:'ready',scope:'router-and-directory'});
    const invalidDirectory=await makeApp({tenancy,company:{
      ...config,databaseUrl:lab.connectionString('postgres','lifehis_invalid_directory',random()),
    },logger:false});
    try {
      assert.equal((await invalidDirectory.inject('/health')).statusCode,200);
      const unavailable=await invalidDirectory.inject('/ready');
      assert.equal(unavailable.statusCode,503);
      assert.deepEqual(unavailable.json(),{status:'unavailable'});
    } finally {await invalidDirectory.close();}
  });

  await t.test('separate company session, no clinical access, and restricted control SQL',async()=>{
    assert.equal((await call(company+'/customers')).statusCode,401);
    const staff=await staffLogin('it-admin',a.staffPasswords['it.admin@lifehis.test']);
    assert.equal(staff.statusCode,200);
    hospitalStaffCookie=cookie(staff);
    assert.equal((await call(company+'/customers',cookie(staff))).statusCode,401);
    assert.equal((await call(company+'/customers',cookie(staff),'POST',initial)).statusCode,401);
    assert.equal((await call(company+'/auth/sign-in',null,'POST',{login:'it.admin@a.pilot.test',password:a.staffPasswords['it.admin@lifehis.test']})).statusCode,401);
    assert.equal((await staffLogin('super-admin',credentials.password)).statusCode,401);
    assert.equal((await call(base+'/patients/'+shared,operatorCookie)).statusCode,401);
    assert.equal((await call(base+'/accounts/groups',operatorCookie)).statusCode,401);
    assert.equal((await call(company+'/customers',operatorCookie,'POST',{...initial,status:'active'})).statusCode,400);
    assert.equal((await call(company+'/customers',operatorCookie,'POST',initial,{origin:'https://other.test'})).statusCode,403);
    const restricted=await lab.connect('postgres',{user:'company_app',password:credentials.runtime});
    try {
      await assert.rejects(restricted.query("UPDATE company.customers SET status='active'"),{code:'42501'});
      await assert.rejects(restricted.query('DELETE FROM company.events'),{code:'42501'});
      await assert.rejects(restricted.query('SELECT password_hash FROM company.memberships'),{code:'42501'});
    } finally {await restricted.end();}
    await assert.rejects(lab.connect(a.database,{user:'company_app',password:credentials.runtime}),{code:'42501'});
    await assert.rejects(lab.connect('postgres',{user:a.principal,password:a.secret}),{code:'42501'});
  });

  const provision=managedProvisioner(lab);
  let fault=true;
  worker=await startCompanyWorker(lab,{provision:async(...args)=>{
    const result=await provision(...args);
    if(fault) {fault=false;throw new Error('Synthetic test fault after database validation');}
    return result;
  }});
  let customer,registered;
  await t.test('Chrome onboarding, failed validation and retry, explicit activation, and real C workflows',async()=>{
    browser=await chromium.launch({executablePath:process.env.HIS_CHROME||'/usr/bin/google-chrome'});
    const button=(page,name)=>page.getByRole('button',{name,exact:true});
    const page=await browser.newPage({viewport:{width:1649,height:929}});
    page.setDefaultTimeout(30000);
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    const shot=async(page,name)=>{if(proof) {await mkdir(proof,{recursive:true});await page.screenshot({path:join(proof,name+'.png'),animations:'disabled'});}};
    async function action(page,path,click,{status=202,read=false}={}) {
      const observed=page.waitForResponse(response=>new URL(response.url()).pathname===path && response.request().method()==='POST');
      await click();
      const response=await observed;
      assert.equal(response.status(),status,path);
      if(read) return response.json();
    }
    await page.goto(url+'/superadmin');
    await page.getByLabel('Company username or email').fill(credentials.login);
    await page.getByLabel('Password',{exact:true}).fill(credentials.password);
    await action(page,company+'/auth/sign-in',()=>button(page,'Sign in').click(),{status:200});
    await page.getByText('Hospital A',{exact:true}).waitFor();
    await shot(page,'connected-company-list');
    const card=key=>page.locator('button[data-sa="filter"][data-key="'+key+'"]');
    await card('ready').click();
    assert.equal(await card('ready').getAttribute('aria-pressed'),'true');
    await page.getByText('No hospitals match these filters.').waitFor();
    await button(page,'Clear filters').click();
    await page.getByLabel('Search hospitals').fill('Hospital A');
    assert.equal(await page.getByRole('row').count(),2);
    await button(page,'Clear filters').click();
    await page.setViewportSize({width:1024,height:768});
    await shot(page,'refined-company-1024');
    await page.setViewportSize({width:390,height:844});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390);
    await shot(page,'refined-company-390');
    await page.setViewportSize({width:1649,height:929});
    await button(page,'Onboard hospital').click();
    const drawer=page.getByRole('dialog',{name:'Onboard hospital'});
    await drawer.waitFor();
    await shot(page,'connected-new-client-drawer');
    for(const [name,value] of Object.entries(initial)) await drawer.locator('[name="'+name+'"]').fill(value);
    customer=await action(page,company+'/customers',()=>button(drawer,'Submit onboarding request').click(),{read:true});
    assert.equal(customer.status,'queued');
    const detail=page.getByRole('dialog',{name:initial.name});
    await detail.getByText('Queued',{exact:true}).waitFor();
    await detail.getByText('Staff sign-in locked',{exact:true}).waitFor();
    const [duplicate,sameEmail]=await Promise.all([
      call(company+'/customers',operatorCookie,'POST',initial),
      call(company+'/customers',operatorCookie,'POST',{...initial,name:'Duplicate reserved account',code:'DUP-ACCOUNT'}),
    ]);
    assert.equal(duplicate.statusCode,409);
    assert.equal(sameEmail.statusCode,409);
    assert.equal((await staffLogin(initial.adminLogin,initial.adminPassword)).statusCode,401);
    assert.equal((await call(company+'/customers/'+customer.id+'/activate',operatorCookie,'POST')).statusCode,409);
    const masked=await call(company+'/customers',operatorCookie);
    assert.doesNotMatch(masked.body,/runtime_secret|password_hash|pilot_runtime|postgresql:/);

    await worker.run();
    await detail.getByText('Failed',{exact:true}).waitFor();
    await detail.getByText('Database provisioning or validation failed.',{exact:true}).waitFor();
    assert.equal((await staffLogin(initial.adminLogin,initial.adminPassword)).statusCode,401);
    await shot(page,'connected-failed');
    const dbName='pilot_hospital_'+customer.id.replaceAll('-','');
    const db=await lab.connect(dbName);
    const {rows:[counts]}=await db.query('SELECT (SELECT count(*)::int FROM his.z_service_centers) AS history,(SELECT count(*)::int FROM his.patients) AS patients,(SELECT count(*)::int FROM his.facilities) AS facilities');
    assert.equal(counts.patients,0);
    assert.equal(counts.facilities,1);
    assert.ok(counts.history>0);

    await button(detail,'Retry provisioning').click();
    await action(page,company+'/customers/'+customer.id+'/retry',()=>button(page.getByRole('dialog'),'Confirm retry').click());
    assert.equal((await call(company+'/customers/'+customer.id+'/retry',operatorCookie,'POST')).statusCode,409);
    await worker.run();
    await detail.getByText('Ready for activation',{exact:true}).waitFor();
    await detail.getByText('Setup validation passed',{exact:false}).waitFor();
    await shot(page,'refined-ready-drawer');
    assert.equal((await staffLogin(initial.adminLogin,initial.adminPassword)).statusCode,401);
    assert.equal((await db.query('SELECT count(*)::int AS n FROM his.z_service_centers')).rows[0].n,counts.history);

    await db.query("UPDATE his.employees SET active=false WHERE facility_id='MAIN' AND id='IT01'");
    await button(detail,'Activate hospital').click();
    await action(page,company+'/customers/'+customer.id+'/activate',()=>button(page.getByRole('dialog'),'Confirm activation').click());
    await worker.run();
    await detail.getByText('Activation checks failed.',{exact:true}).waitFor();
    assert.equal((await staffLogin(initial.receptionLogin,initial.receptionPassword)).statusCode,401);
    await db.query("UPDATE his.employees SET active=true WHERE facility_id='MAIN' AND id='IT01'");
    await button(detail,'Retry provisioning').click();
    await action(page,company+'/customers/'+customer.id+'/retry',()=>button(page.getByRole('dialog'),'Confirm retry').click());
    await worker.run();
    await detail.getByText('Ready for activation',{exact:true}).waitFor();

    await button(detail,'Activate hospital').click();
    await action(page,company+'/customers/'+customer.id+'/activate',()=>button(page.getByRole('dialog'),'Confirm activation').click());
    await worker.run();
    await detail.getByText('Active',{exact:true}).waitFor();
    assert.equal(await detail.getByRole('link',{name:/Open staff sign-in/}).getAttribute('href'),'/#op');
    await detail.getByText('Activation checks passed',{exact:false}).waitFor();
    await shot(page,'refined-active-drawer');
    await button(detail,'View Activity Log').click();
    assert.equal(await page.getByLabel('Hospital',{exact:true}).inputValue(),customer.id);
    for(const message of ['Onboarding requested','Provisioning failed','Retry requested','Database validated','Activation failed','Hospital activated']) {
      await page.getByRole('row').filter({hasText:initial.name}).getByText(message,{exact:true}).first().waitFor();
    }
    await shot(page,'connected-activity');
    await page.close();

    async function hospitalPage(role,start) {
      const page=await browser.newPage({viewport:{width:1440,height:1000}});
      page.setDefaultTimeout(30000);
      page.on('pageerror',error=>errors.push(error.message));
      const signedIn=await page.request.post(url+base+'/auth/sign-in',{
        data:{login:initial[role+'Login'],password:initial[role+'Password']},
      });
      assert.equal(signedIn.status(),200);
      await page.goto(url+'/#'+start);
      return page;
    }
    const hospitalAdmin=await hospitalPage('admin','admin');
    await hospitalAdmin.locator('header').getByText(initial.name,{exact:true}).waitFor();
    await hospitalAdmin.locator('[data-adm-tile="Service Center Master"]').click();
    await button(hospitalAdmin,'Add service center').click();
    const center=hospitalAdmin.getByRole('dialog');
    await center.getByLabel('Service center code *').fill('SC-CEDAR');
    await center.getByLabel('Service center name *').fill('Cedar Radiology');
    await center.getByLabel('Service center area *',{exact:true}).selectOption('Radiology / Imaging');
    await button(center,'Create service center').click();
    await hospitalAdmin.getByRole('row').getByText('Cedar Radiology',{exact:true}).waitFor();
    const reception=await hospitalPage('reception','op');
    await reception.getByLabel('Mobile number *',{exact:true}).fill('0000000117');
    await reception.getByLabel('First name *',{exact:true}).fill('Cedar');
    await reception.getByLabel('Last name',{exact:true}).fill('Fixture');
    await reception.getByLabel('Age *',{exact:true}).fill('31');
    await reception.getByLabel('Department',{exact:true}).selectOption('D01');
    registered=await action(reception,base+'/patients/registrations',()=>button(reception,'Register & generate token').click(),{status:201,read:true});
    await button(reception,'Print token').click();
    await reception.getByRole('dialog').getByText(initial.name,{exact:true}).waitFor();
    await reception.getByRole('dialog').getByText(registered.token.code,{exact:true}).waitFor();
    await shot(reception,'onboarded-hospital-token');
    await button(reception,'Close').click();
    await button(reception,'View in token queue').click();
    const tokenRow=reception.getByRole('row').filter({hasText:registered.token.code});
    await tokenRow.getByText('Cedar Fixture',{exact:true}).waitFor();
    await action(reception,base+'/op/queue/actions',()=>button(tokenRow,'Call').click(),{status:200});
    await tokenRow.getByText('Called',{exact:true}).waitFor();
    await shot(reception,'onboarded-hospital-queue');
    await button(hospitalAdmin,'Back to Administration').click();
    await hospitalAdmin.locator('[data-adm-tile="Audit Log"]').click();
    const registrationAudit=hospitalAdmin.getByRole('row').filter({hasText:'Patient registration'});
    await registrationAudit.getByText('OP Reception',{exact:true}).waitFor();
    await shot(hospitalAdmin,'onboarded-hospital-audit');
    await hospitalAdmin.close();
    await db.end();
    await reception.close();
    assert.deepEqual(errors,[]);
  });

  await t.test('customer details and paged activity enforce company authorization and stable customer scope',async()=>{
    const staff=hospitalStaffCookie;
    assert.ok(staff);
    const detailPath=company+'/customers/'+customer.id;
    const activityPath=company+'/activity?customerId='+customer.id+'&limit=2';
    for(const path of [detailPath,activityPath]) {
      assert.equal((await call(path,null)).statusCode,401);
      assert.equal((await call(path,staff)).statusCode,401);
    }
    assert.equal((await call(company+'/customers/'+randomUUID(),operatorCookie)).statusCode,404);
    assert.equal((await call(company+'/activity?customerId=invalid',operatorCookie)).statusCode,400);
    assert.equal((await call(activityPath+'&before=9999999999999999999',operatorCookie)).statusCode,400);
    const details=await call(detailPath,operatorCookie);
    assert.equal(details.statusCode,200);
    assert.deepEqual(details.json().accounts,[{kind:'admin',login:initial.adminLogin},{kind:'reception',login:initial.receptionLogin}]);
    assert.equal(details.json().validation.action,'Hospital activated');
    assert.doesNotMatch(details.body,/runtime_secret|password_hash|database_name|postgresql:/);
    const first=(await call(activityPath,operatorCookie)).json();
    assert.equal(first.items.length,2);
    assert.ok(first.nextBefore);
    const second=(await call(activityPath+'&before='+first.nextBefore,operatorCookie)).json();
    assert.equal(second.items.length,2);
    for(const item of [...first.items,...second.items]) assert.equal(item.customerId,customer.id);
    assert.ok(BigInt(first.items.at(-1).id)>BigInt(second.items[0].id));
    const other=(await call(company+'/activity?customerId='+randomUUID()+'&limit=2',operatorCookie)).json();
    assert.deepEqual(other,{items:[],nextBefore:null});
  });

  await t.test('existing A/B patient, master and audit data stay separate',async()=>{
    const cAdmin=cookie(await staffLogin(initial.adminLogin,initial.adminPassword));
    const cReception=cookie(await staffLogin(initial.receptionLogin,initial.receptionPassword));
    cedarReceptionCookie=cReception;
    assert.equal((await call(base+'/patients/'+shared,cReception)).statusCode,404);
    const found=(await call(base+'/admin/audit?source=his.service_centers',cAdmin)).json().items;
    assert.ok(found.some(row=>row.after?.code==='SC-CEDAR' && row.actorName===initial.contactName));
    const patientAudit=(await call(base+'/admin/audit?source=his.patients',cAdmin)).json().items;
    const event=patientAudit.find(row=>row.record.id===registered.patient.id);
    assert.equal(event?.action,'INSERT');
    assert.equal(event.actorId,'REC01');
    assert.equal(event.prior,null);
    assert.equal(event.after,null);
    const queue=(await call(base+'/op/queue',cReception)).json().items;
    assert.ok(queue.some(row=>row.id===registered.token.id && row.status==='Called'));
    const otherAdmins=[];
    for(const fixture of [a,b]) {
      const auth=cookie(await fixtureLogin(fixture,'reception.one'));
      assert.equal((await call(base+'/patients/'+shared,auth)).json().name,fixture.hospitalName+' Synthetic');
      assert.equal((await call(base+'/patients/'+registered.patient.id,auth)).statusCode,404);
      assert.ok((await call(base+'/op/queue',auth)).json().items.every(row=>row.id!==registered.token.id));
      const admin=cookie(await fixtureLogin(fixture,'it.admin'));
      otherAdmins.push(admin);
      assert.ok((await call(base+'/admin/service-centers?q=SC-CEDAR',admin)).json().items.length===0);
      assert.ok((await call(base+'/admin/audit?source=his.service_centers',admin)).json().items.every(row=>row.after?.code!=='SC-CEDAR'));
    }
    const before=await call(base+'/dashboard/summary',cAdmin);
    assert.equal(before.statusCode,200);
    const write=await call(base+'/patients/registrations',cAdmin,'POST',{
      firstName:'Cedar Admin',lastName:'Synthetic',age:20,mobile:'0000000576',sex:'Other',address:'',category:'General',departmentId:'D01',consultantId:'DR02',visitMode:'Walk-in',
    },{'idempotency-key':randomUUID()});
    assert.equal(write.statusCode,201,write.body);
    const after=await call(base+'/dashboard/summary',cAdmin);
    assert.equal(after.statusCode,200);
    assert.equal(after.json().visits,before.json().visits+1);
    const {patient}=write.json();
    for(const admin of otherAdmins) {
      assert.equal((await call(base+'/patients/'+patient.id,admin)).statusCode,404);
    }
  });

  await t.test('company directory, activation, accounts and hospital data survive a PostgreSQL and app restart',async()=>{
    const existing=cedarReceptionCookie;
    assert.ok(existing);
    await stop();
    await boot();
    assert.equal((await call(company+'/me',operatorCookie)).statusCode,200);
    const list=(await call(company+'/customers',operatorCookie)).json();
    assert.equal(list.length,3);
    assert.equal(list.find(row=>row.id===customer.id).status,'active');
    assert.equal((await call(base+'/patients/'+registered.patient.id,existing)).json().name,'Cedar Fixture');
    const cAdmin=await staffLogin(initial.adminLogin,initial.adminPassword);
    assert.equal(cAdmin.statusCode,200);
    assert.equal((await call(base+'/admin/service-centers?q=SC-CEDAR',cookie(cAdmin))).json().items.length,1);
    const activity=(await call(company+'/activity',operatorCookie)).json();
    assert.equal(activity.filter(row=>row.action==='Hospital activated').length,1);
  });
});

test('the untouched v16 prototype contains the connected company screens', {skip:!proof,timeout:60000},async t=>{
  const browser=await chromium.launch({executablePath:process.env.HIS_CHROME||'/usr/bin/google-chrome'});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:1649,height:929}});
  await mkdir(proof,{recursive:true});
  await page.goto(pathToFileURL(resolve('reference/LIFE-HIS-Flash (12).html')).href+'#superadmin',{waitUntil:'domcontentloaded'});
  await page.getByRole('heading',{name:'Super Admin · Client Licensing'}).waitFor();
  await page.screenshot({path:join(proof,'v16-company-list.png'),animations:'disabled'});
  await page.getByRole('button',{name:'Add Client / Branch',exact:true}).click();
  await page.getByRole('heading',{name:'Add new client'}).waitFor();
  await page.screenshot({path:join(proof,'v16-new-client-drawer.png'),animations:'disabled'});
});
