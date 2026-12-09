import assert from 'node:assert/strict';
import { mkdir,readFile } from 'node:fs/promises';
import { basename,resolve } from 'node:path';
import { chromium } from 'playwright';
import pg from 'pg';

const origin='http://127.0.0.1:4183';
const output=resolve(process.argv[2]??'test-results/service-workspace');
await mkdir(output,{recursive:true});
const preview=new URL('../.finance-preview/',import.meta.url);
const secret=(await readFile(new URL('demo-password',preview),'utf8')).trim();
const clusterPort=Number((await readFile(new URL('postgres/postmaster.pid',preview),'utf8')).split('\n')[3]);
const {customers}=JSON.parse(await readFile(new URL('preview-secrets.json',preview),'utf8'));
const pilot=customers.find(c=>c.database==='pilot_hospital_a');
const db=new pg.Client({host:'127.0.0.1',port:clusterPort,database:pilot.database,user:pilot.principal,password:pilot.secret});
await db.connect();
const browser=await chromium.launch({executablePath:process.env.HIS_CHROME??'/usr/bin/google-chrome'});
const code='REVIEW-'+Date.now().toString(36).toUpperCase();
const name='Review fixture · Branch service '+code;
const revisedName=name+' revised';
const servicePath='/api/v1/admin/services';
const errors=[];
const screenshot=(page,name)=>page.screenshot({path:resolve(output,name+'.png'),animations:'disabled'});
async function enter(username,viewport) {
  const page=await browser.newPage({viewport});
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(origin+'/#admin');
  await page.getByLabel('Staff username or email').fill(username);
  await page.getByLabel('Password').fill(secret);
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await page.locator('[data-adm-tile="Services & Tariff Master"]').click();
  await page.getByRole('heading',{name:'Services & Tariff Master',exact:true}).waitFor();
  return page;
}
const workspace=page=>page.getByRole('region',{name:'Service configuration'});
const switchFacility=(page,facility)=>workspace(page).locator('[name=workspaceFacility]').selectOption(facility);
const section=page=>workspace(page).locator('.service-tariff-head');
const saveResponse=(page,path=servicePath+'/workspace')=>page.waitForResponse(r=>new URL(r.url()).pathname===path&&r.request().method()==='POST');
const request=(page,path,body)=>page.evaluate(async ({path,body})=>(await fetch(path,{
  method:body?'POST':'GET',headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined,
})).status,{path,body});
async function fillLocation(form,code) {
  await form.getByLabel('Service code *').fill(code);
  const department=form.getByLabel('Department *');
  await department.selectOption({index:1});
  const center=form.getByLabel('Service center *');
  if(!await center.inputValue()) await center.selectOption({index:1});
  await form.getByLabel('Standard tariff (₹) *').fill('510.25');
  await form.getByLabel('GST % *').selectOption('0');
  await form.getByLabel('Available at this facility').check();
}
try {
  const desktop=await enter('it-admin',{width:1920,height:1080});
  const servedAsset=await desktop.evaluate(()=>performance.getEntriesByType('resource')
    .map(item=>item.name).find(name=>/\/assets\/reference-admin-[^/]+\.js$/.test(name)));
  assert.ok(servedAsset,'Expected the generated Administration script');
  const served=await fetch(servedAsset);
  assert.equal(served.status,200);
  assert.deepEqual(Buffer.from(await served.arrayBuffer()),await readFile(new URL('../web/dist/assets/'+basename(servedAsset),import.meta.url)));
  const catalogue=desktop.getByRole('region',{name:'Service catalogue'});
  assert.equal(await catalogue.getByRole('button',{name:'Tariff groups',exact:true}).count(),0);
  assert.equal(await desktop.getByRole('button',{name:'Tariff Group Master',exact:true}).count(),0);
  await catalogue.getByRole('button',{name:'Bulk tariff revision',exact:true}).click();
  assert.ok(await desktop.getByRole('button',{name:'Apply revision',exact:true}).isDisabled());
  await desktop.getByRole('button',{name:'Close',exact:true}).click();
  await screenshot(desktop,'01-catalogue-desktop');

  await catalogue.getByRole('button',{name:'Add service',exact:true}).click();
  const form=workspace(desktop);
  await form.getByLabel('Service name *').fill(name);
  await form.getByLabel('Service classification *').selectOption('radiology');
  await fillLocation(form,code);
  const mainDepartment=await form.getByLabel('Department *').inputValue();
  const mainCenter=await form.getByLabel('Service center *').inputValue();
  await form.getByLabel('General proposed price').fill('12.345');
  await form.getByRole('button',{name:'Create service',exact:true}).click();
  await form.getByRole('alert').getByText(/Enter a valid proposed amount/).waitFor();
  await form.getByLabel('General proposed price').fill('0');
  await form.getByLabel('Deluxe proposed price').fill('19.75');
  const today=await form.getByLabel('Default effective date').inputValue();
  await form.getByLabel('General effective date').fill('2000-01-01');
  await form.getByRole('button',{name:'Create service',exact:true}).click();
  await form.getByRole('alert').getByText(/Choose today or a future effective date/).waitFor();
  await form.getByLabel('General effective date').fill('');

  const future=new Date(today+'T00:00:00Z');
  future.setUTCDate(future.getUTCDate()+5);
  await form.getByLabel('Deluxe effective date').fill(future.toISOString().slice(0,10));
  await form.evaluate(el=>{el.querySelector('[name=name]').focus({preventScroll:true});});
  await desktop.locator('[data-scroll=main]').evaluate(el=>el.scrollTo(0,16));
  await screenshot(desktop,'02-create-service-desktop');

  await switchFacility(desktop,'BRANCH');
  await form.getByRole('button',{name:'Configure this facility'}).waitFor();
  await screenshot(desktop,'03-branch-selection-desktop');
  await form.getByRole('button',{name:'Configure this facility'}).click();
  await fillLocation(form,code+'-B');
  const branchCenter=await form.getByLabel('Service center *').inputValue();
  assert.notEqual(branchCenter,mainCenter);
  assert.ok(mainDepartment);
  assert.equal(await form.getByLabel('Deluxe proposed price').count(),0);
  await form.getByLabel('General proposed price').fill('47.50');
  await form.getByLabel('AC proposed price').fill('68');
  await switchFacility(desktop,'MAIN');
  assert.equal(await form.getByLabel('General proposed price').inputValue(),'0');
  assert.equal(await form.getByLabel('Deluxe proposed price').inputValue(),'19.75');
  assert.equal(await form.getByLabel('AC proposed price').count(),0);
  await section(desktop).scrollIntoViewIfNeeded();
  await screenshot(desktop,'04-main-tariffs-desktop');
  await switchFacility(desktop,'BRANCH');
  assert.equal(await form.getByLabel('General proposed price').inputValue(),'47.50');

  await desktop.setViewportSize({width:1600,height:900});
  await form.getByRole('button',{name:'Compare branches',exact:true}).click();
  const compare=form.getByRole('region',{name:'Current and proposed branch prices'});
  const general=compare.getByRole('row').filter({has:desktop.getByRole('rowheader',{name:'General',exact:true})});
  await general.getByText(/Proposed · ₹0 ·/).waitFor();
  await general.getByText(/Proposed · ₹47.5 ·/).waitFor();
  await compare.getByRole('row').filter({hasText:'Deluxe'}).getByText('Not offered',{exact:true}).waitFor();
  await screenshot(desktop,'10-compare-proposed-1600');
  await compare.getByRole('button',{name:'Hospital A'}).click();
  assert.equal(await form.locator('[name=workspaceFacility]').inputValue(),'MAIN');
  assert.equal(await form.getByLabel('General proposed price').inputValue(),'0');

  const creating=saveResponse(desktop);
  await form.getByRole('button',{name:'Create service',exact:true}).click();
  const created=await creating;
  assert.equal(created.status(),200,await created.text());
  const saved=await created.json();
  const createPayload=created.request().postDataJSON();
  assert.equal(saved.branches.length,2);
  const mainBranch=saved.branches.find(branch=>branch.facilityId==='MAIN');
  const row=desktop.getByRole('row').filter({hasText:code});
  await row.getByRole('button',{name:'Edit '+name}).click();
  await form.getByLabel('General proposed price').waitFor();
  assert.match(await form.locator('[data-tariff-row]').first().innerText(),/₹0/);
  assert.match(await form.locator('[data-tariff-row]').filter({hasText:'Deluxe'}).innerText(),/Not configured.*1 scheduled/s);
  await switchFacility(desktop,'BRANCH');
  assert.match(await form.locator('[data-tariff-row]').filter({hasText:'General'}).innerText(),/₹47.5/);
  await section(desktop).scrollIntoViewIfNeeded();
  await screenshot(desktop,'05-branch-tariffs-desktop');

  // Change BRANCH first in the transaction, then trigger a duplicate MAIN date.
  await form.getByLabel('Standard tariff (₹) *').fill('699.99');
  await switchFacility(desktop,'MAIN');
  await form.getByLabel('General proposed price').fill('11');
  const failing=saveResponse(desktop);
  await form.getByRole('button',{name:'Save changes',exact:true}).click();
  const failed=await failing;
  assert.equal(failed.status(),409,await failed.text());
  await form.getByRole('alert').waitFor();
  assert.match(await form.getByRole('alert').innerText(),/General already has a revision/);
  assert.equal(await form.getByLabel('General proposed price').inputValue(),'11');
  await screenshot(desktop,'08-failed-save-desktop');
  const readRows=()=>db.query(`SELECT s.facility_id,s.id,s.name,s.standard_minor,g.code,r.effective_from::text,r.amount_minor,r.active,
      r.created_user_id FROM his.services s JOIN his.service_tariff_revisions r
      ON (r.facility_id,r.service_id)=(s.facility_id,s.id) JOIN his.tariff_groups g ON (g.facility_id,g.id)=(r.facility_id,r.tariff_group_id)
      WHERE s.logical_service_id=$1 ORDER BY s.facility_id,g.code,r.effective_from`,[saved.logicalId]);
  const failedRows=(await readRows()).rows;
  assert.equal(failedRows.length,4);
  assert.ok(failedRows.every(row=>row.standard_minor===51025&&row.created_user_id));
  await form.getByLabel('General proposed price').fill('');
  await switchFacility(desktop,'BRANCH');
  assert.equal(await form.getByLabel('Standard tariff (₹) *').inputValue(),'699.99');
  await form.getByLabel('Service name *').fill(revisedName);
  await form.getByLabel('AC change').selectOption('inactive');
  await form.getByLabel('AC effective date').fill(future.toISOString().slice(0,10));
  const correcting=saveResponse(desktop);
  await form.getByRole('button',{name:'Save changes',exact:true}).click();
  const corrected=await correcting;
  assert.equal(corrected.status(),200,await corrected.text());
  const rows=(await readRows()).rows;
  assert.equal(rows.length,5);
  assert.ok(rows.every(row=>row.name===revisedName));
  assert.equal(rows.find(r=>r.facility_id==='MAIN'&&r.code==='GENERAL').id,mainBranch.id);
  assert.deepEqual(rows.filter(r=>r.facility_id==='BRANCH'&&r.code==='AC').map(r=>[r.standard_minor,r.active,r.amount_minor]),[[69999,true,6800],[69999,false,null]]);

  const laptop=await enter('it-admin',{width:1366,height:768});
  await laptop.getByRole('row').filter({hasText:code}).getByRole('button',{name:'Edit '+revisedName}).click();
  await switchFacility(laptop,'BRANCH');
  await workspace(laptop).getByLabel('Standard tariff (₹) *').waitFor();
  assert.equal(await workspace(laptop).getByLabel('Standard tariff (₹) *').inputValue(),'699.99');
  assert.equal(await workspace(laptop).getByLabel('Service center *').inputValue(),branchCenter);
  assert.equal(await workspace(laptop).locator('.tariff-scroll').evaluate(el=>el.scrollWidth<=el.clientWidth),true);
  await screenshot(laptop,'07-reopened-service-laptop');
  await workspace(laptop).getByRole('button',{name:'Cancel',exact:true}).click();
  await laptop.getByRole('button',{name:'Edit Review fixture · Ultrasound',exact:true}).click();
  await workspace(laptop).locator('[data-tariff-row]').filter({hasText:'General'}).getByRole('button',{name:'History'}).click();
  const history=workspace(laptop).locator('[data-history-panel]');
  await history.getByText(/Superseded/).first().waitFor();
  assert.equal(await history.getByText(/Superseded/).count(),5);
  await history.getByRole('button',{name:'Older revisions'}).click();
  await history.getByText(/Superseded/).nth(5).waitFor();
  await history.scrollIntoViewIfNeeded();
  await screenshot(laptop,'06-tariff-history-laptop');
  await workspace(laptop).getByRole('button',{name:'Compare branches',exact:true}).click();
  const fixtureComparison=workspace(laptop).getByRole('region',{name:'Current and proposed branch prices'});
  await fixtureComparison.getByText('₹0',{exact:true}).waitFor();
  await fixtureComparison.getByText('₹475',{exact:true}).waitFor();
  await fixtureComparison.getByText('Tariff not configured',{exact:true}).waitFor();
  await screenshot(laptop,'11-compare-saved-1366');
  await workspace(laptop).getByRole('button',{name:'Cancel',exact:true}).click();
  await laptop.getByRole('button',{name:'Edit Review fixture · Main-only service',exact:true}).click();
  await switchFacility(laptop,'BRANCH');
  await workspace(laptop).getByText('This service has no configuration at this facility.').waitFor();
  await workspace(laptop).getByRole('button',{name:'Compare branches',exact:true}).click();
  await workspace(laptop).getByText('Service not configured',{exact:true}).first().waitFor();
  await workspace(laptop).getByText('Inactive',{exact:true}).waitFor();
  await screenshot(laptop,'12-unconfigured-branch-1366');

  const other=await enter('it-admin-b',{width:1366,height:768});
  assert.equal(await other.getByLabel('Catalogue facility').count(),0);
  assert.equal(await request(other,servicePath+'?facilityId=BRANCH'),403);
  assert.equal(await request(other,servicePath+'/workspace',createPayload),403);
  assert.equal(await request(other,servicePath+'/identities/'+saved.logicalId),404);
  assert.equal(await request(other,servicePath+'/tariff-comparison?facilities=MAIN,BRANCH'),403);
  assert.equal(await request(other,servicePath+'/tariff-comparison?logicalId='+saved.logicalId),404);
  await other.getByRole('button',{name:'Add service',exact:true}).click();
  await workspace(other).getByText('No tariff groups are enabled for this facility.').waitFor();
  await section(other).scrollIntoViewIfNeeded();
  await screenshot(other,'09-no-groups-laptop');
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({desktop:'1920×1080',comparison:'1600×900',laptop:'1366×768',chrome:browser.version(),code,
    tariffRows:rows.length,servedAsset:basename(servedAsset),screenshots:output},null,2));
} finally {
  await browser.close();
  await db.end();
}
