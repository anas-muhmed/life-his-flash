import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startLocal } from '../scripts/local-runtime.mjs';

test('Chrome verifies Service Center create, search, edit, duplicate handling and status', {timeout:70_000}, async t=>{
  const run=await startLocal();
  let browser;
  t.after(async()=>{try { await browser?.close(); } finally { await run.stop(); }});
  browser=await chromium.launch({headless:true,executablePath:process.env.HIS_CHROME || '/usr/bin/google-chrome'});
  const btn=(page,name)=>page.getByRole('button',{name,exact:true});
  async function login(alias) {
    const context=await browser.newContext({viewport:{width:1440,height:1000}});
    const page=await context.newPage();
    page.setDefaultTimeout(7000);
    await page.goto(run.url+'/#admin');
    const username=alias+'@lifehis.test';
    await page.getByLabel('Staff email').fill(username);
    await page.getByLabel('Password').fill(run.staff[username]);
    await btn(page,'Sign in').click();
    return page;
  }
  const [first,second]=await Promise.all([login('it.admin'),login('it.reviewer')]);
  await first.getByRole('heading',{name:'Service Center Master'}).waitFor();
  assert.equal(await btn(first,'Department Master').isDisabled(),true);
  const edit=first.getByRole('dialog');
  const create=async name=>{
    await btn(first,'Add service center').click();
    await edit.getByLabel('Code *').fill('SC-CHROME');
    await edit.getByLabel('Service center name *').fill(name);
    await edit.getByLabel('Type',{exact:true}).selectOption('Diagnostic');
    await edit.getByLabel('Location').fill('Block D');
    await btn(first,'Create service center').click();
  };
  const row=page=>page.getByRole('row').filter({hasText:'SC-CHROME'});
  await create('Imaging Demo Center');
  await row(first).waitFor();
  await second.getByLabel('Search service centers').fill('Block D');
  await btn(second,'Search').click();
  await row(second).waitFor();
  await create('Duplicate Demo Center');
  await edit.getByRole('alert').filter({hasText:'This code already exists'}).waitFor();
  await btn(first,'Cancel').click();
  await btn(row(first),'Edit').click();
  await edit.getByLabel('Location').fill('Ground floor annex');
  await btn(first,'Save changes').click();
  await row(first).getByText('Ground floor annex').waitFor();
  await btn(row(first),'Deactivate').click();
  await btn(first,'Deactivate service center').click();
  await row(first).getByText('Inactive',{exact:true}).waitFor();
  await second.reload();
  await row(second).getByText('Inactive',{exact:true}).waitFor();
  await btn(row(second),'Activate').click();
  await btn(second,'Activate service center').click();
  await row(second).getByText('Active',{exact:true}).waitFor();
  if (process.env.HIS_ADMIN_SCREENSHOT) await second.screenshot({path:process.env.HIS_ADMIN_SCREENSHOT});
  const receptionist=await login('reception.one');
  await receptionist.getByText('Your staff role cannot view Administration masters.').waitFor();
});
