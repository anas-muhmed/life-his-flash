import assert from 'node:assert/strict';
import test from 'node:test';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright';
import {startLocal} from '../scripts/local-runtime.mjs';

const tile=(page,name)=>page.locator(`[data-adm-tile="${name}"]`);
const button=(page,name)=>page.getByRole('button',{name,exact:true});
const bind=(page,name)=>page.locator(`[data-bind="${name}"]`);
const back=page=>button(page,'Back to Administration').click();
const toast=(page,msg)=>page.getByRole('status').getByText(msg,{exact:true}).waitFor();

async function session(browser,run,viewport) {
  const page=await browser.newPage({viewport});
  page.setDefaultTimeout(9000);
  await page.goto(run.url+'/#admin');
  const login='it.admin@lifehis.test';
  await page.getByLabel('Staff username or email').fill(login);
  await page.getByLabel('Password').fill(run.staff[login]);
  await button(page,'Sign in').click();
  await tile(page,'Service Center Master').waitFor();
  return page;
}

test('v16 Administration workflow saves configuration, delegates a registered feature and shows protected history in Chrome',{timeout:90000},async t=>{
  const run=await startLocal();
  let browser;
  t.after(async()=>{await browser?.close();await run.stop();});
  browser=await chromium.launch({executablePath:process.env.HIS_CHROME||'/usr/bin/google-chrome'});
  const page=await session(browser,run,{width:1649,height:929});
  const problems=[];
  page.on('pageerror',error=>problems.push(error.message));
  assert.equal(await page.locator('[data-adm-tile]').count(),16);
  assert.equal(await tile(page,'Super Admin & Licensing').getAttribute('aria-disabled'),'true');
  const company=page.locator('aside [data-to="superadmin"]');
  assert.equal(await company.getAttribute('aria-disabled'),'true');
  await company.click({force:true});
  await toast(page,'Permission denied');
  await tile(page,'Hospital Settings').click();
  await bind(page,'S.b1.displayName').fill('Synthetic Preview Hospital');
  await button(page,'Save settings').click();
  await toast(page,'Settings saved');
  await page.reload();
  await bind(page,'S.b1.displayName').waitFor();
  assert.equal(await bind(page,'S.b1.displayName').inputValue(),'Synthetic Preview Hospital');

  await back(page);
  await tile(page,'Follow-up Duration Config').click();
  await bind(page,'S.adm.fu').fill('21');
  await button(page,'Save configuration').click();
  await toast(page,'Configuration saved');
  await page.getByText('Current setting: 21 days',{exact:true}).waitFor();

  await back(page);
  await tile(page,'Visit Type Master').click();
  await button(page,'Add visit type').click();
  await bind(page,'S.form.code').fill('VID');
  await bind(page,'S.form.name').fill('Video appointment');
  await button(page,'Save').click();
  await toast(page,'Visit type saved');
  await page.getByRole('row').filter({hasText:'Video appointment'}).waitFor();

  await back(page);
  await tile(page,'SOAP Master').click();
  await button(page,'Add template').click();
  await bind(page,'S.form.departmentId').selectOption('D02');
  await bind(page,'S.form.text').fill('Synthetic SOAP text');
  await button(page,'Save template').click();
  await toast(page,'Template saved');
  await page.getByRole('row').filter({hasText:'Synthetic SOAP text'}).waitFor();

  await back(page);
  await tile(page,'OPD Scheduling Master').click();
  await button(page,'Mon').click();
  await button(page,'Save schedule').click();
  await toast(page,'Weekly template saved');
  assert.equal(await button(page,'Mon').getAttribute('aria-pressed'),'true');

  await back(page);
  await tile(page,'Role Master').click();
  await page.getByText('IP Management',{exact:true}).last().waitFor();
  await button(page,'Add role').click();
  await bind(page,'S.form.name').fill('<Synthetic Chart Readers>');
  await button(page,'Patient Chart: View').click();
  await button(page,'Save changes').click();
  await toast(page,'Role saved');
  await button(page,'<Synthetic Chart Readers>').click();
  assert.ok(await page.getByText('<Synthetic Chart Readers>',{exact:true}).count()>=2);
  await page.locator('button[data-path="S.adm.rbacTab"][data-val="Employee Role Mapping"]').click();
  await bind(page,'S.b1.employee').selectOption('REC01');
  const roleRow=page.locator('div').filter({has:page.getByText('<Synthetic Chart Readers>',{exact:true})})
    .filter({has:button(page,'Assign')}).last();
  await roleRow.getByRole('button',{name:'Assign',exact:true}).click();
  await toast(page,'Assignment saved');

  await back(page);
  await tile(page,'Audit Log').click();
  const search=page.getByRole('textbox',{name:'Search user, module or event'});
  await search.fill('synthetic preview hospital');
  const event=page.getByRole('row').filter({hasText:'Synthetic Preview Hospital'});
  await event.waitFor();
  assert.deepEqual(await page.getByRole('columnheader').allTextContents(),['Time','User','Module','Event']);
  const [time,user,module]=await event.getByRole('cell').allTextContents();
  assert.match(time,/^\d{1,2}:\d{2}\s*[AP]M/);
  assert.equal(user,'Demo IT Admin');
  assert.equal(module,'Administration');
  await event.getByText('Name set',{exact:true}).waitFor();
  await event.getByText('Hospital display name · Synthetic Preview Hospital',{exact:true}).waitFor();
  await search.fill('demo it admin administration created role');
  await page.getByText('Role · <Synthetic Chart Readers>',{exact:true}).waitFor();
  await search.fill('no such event 123');
  await page.getByText('No audit events match',{exact:true}).waitFor();
  assert.deepEqual(problems,[]);
});

test('capture v16 source and connected master layout at matching viewports',{skip:!process.env.HIS_BATCH1_EVIDENCE_DIR,timeout:90000},async t=>{
  const run=await startLocal();
  let browser;
  t.after(async()=>{await browser?.close();await run.stop();});
  browser=await chromium.launch({executablePath:process.env.HIS_CHROME||'/usr/bin/google-chrome'});
  const directory=resolve(process.env.HIS_BATCH1_EVIDENCE_DIR);
  const source=pathToFileURL(resolve('reference/LIFE-HIS-Flash (12).html')).href+'#admin';
  for(const viewport of [{width:1649,height:929},{width:1024,height:768}]){
    const reference=await browser.newPage({viewport});
    await reference.goto(source);
    const connected=await session(browser,run,viewport);
    for(const [name,page] of [['v16',reference],['connected',connected]]){
      const shot=stage=>page.screenshot({path:resolve(directory,`${name}-${viewport.width}-${stage}.png`),animations:'disabled'});
      await page.evaluate(()=>document.fonts.ready);
      assert.equal(await page.locator('[data-adm-tile]').count(),16);
      await shot('admin');
      for(const [title,noun,key] of [['Service Center Master','service center','center'],['Department Master','department','department']]){
        await tile(page,title).click();
        await button(page,'Add '+noun).waitFor();
        await shot(key+'-list');
        await button(page,'Add '+noun).click();
        await button(page,'Create '+noun).waitFor();
        await shot(key+'-form');
        await button(page,'Cancel').click();
        await back(page);
        await tile(page,title).waitFor();
      }
      await tile(page,'Audit Log').click();
      await page.getByRole('columnheader',{name:'Event',exact:true}).waitFor();
      assert.deepEqual(await page.getByRole('columnheader').allTextContents(),['Time','User','Module','Event']);
      await shot('audit-log');
      await page.context().close();
    }
  }
});
