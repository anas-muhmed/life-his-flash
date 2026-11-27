import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startLocal } from '../scripts/local-runtime.mjs';

test('Chrome verifies the V18 Group Master persistence and connected Service Center workflows', {timeout:110_000}, async t=>{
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
    await page.getByLabel('Staff username or email').fill(username);
    await page.getByLabel('Password').fill(run.staff[username]);
    await btn(page,'Sign in').click();
    return page;
  }
  const [first,second]=await Promise.all([login('it.admin'),login('it.reviewer')]);
  await first.getByRole('heading',{name:'Administration'}).waitFor();
  const tile=(page,name)=>page.locator('[data-adm-tile="'+name+'"]');
  assert.equal(await first.locator('[data-adm-tile]').count(),16);
  await tile(first,'Group Master').click();
  const groupTable=first.locator('[data-scroll="gm-table"]');
  await groupTable.waitFor();
  assert.equal(await first.getByRole('tree',{name:'Group hierarchy'}).count(),0);
  assert.deepEqual(await groupTable.locator('thead th').allTextContents(),['Code','Group Name','Group Type','Parent Path',
    'OP Incomeaccount','IP Incomeaccount','OP Discountaccount','IP Discountaccount','Status','']);
  assert.equal(await groupTable.locator('[data-gmrow]').count(),0);
  const {rows:fixtures}=await run.admin.query(`
    INSERT INTO his.ledgers(group_id,account_type_id,code,name)
    SELECT g.id,t.id,x.code,x.name FROM (VALUES
      ('income','GM-INCOME','Lab Fee Income'),('expense','GM-DISC','Patient Discount'),('asset','GM-ASSET','Petty Cash')
    ) x(root_kind,code,name) JOIN his.account_groups g USING(root_kind)
    CROSS JOIN his.account_types t WHERE t.name='Cash' RETURNING id,code`);
  const ledgerIds=Object.fromEntries(fixtures.map(row=>[row.code,row.id]));
  await first.reload();
  const groupEditor=first.getByRole('dialog',{name:'New Group'});
  async function beginGroup(type,code,name) {
    await btn(first,'New Group').click();
    await groupEditor.getByRole('radio',{name:type,exact:true}).click();
    await groupEditor.getByLabel('Group Code').fill(code);
    await groupEditor.getByLabel('Group Name').fill(name);
  }
  async function createGroup() {
    const written=first.waitForResponse(res=>res.url().endsWith('/api/v1/admin/groups')&&res.request().method()==='POST');
    await btn(groupEditor,'Save Group').click();
    const reply=await written;
    assert.equal(reply.status(),201,await reply.text());
    await first.getByRole('status').getByText('Group created',{exact:true}).waitFor();
    return reply.json();
  }
  await beginGroup('Billing Group','BG-RAD','Radiology Charges');
  assert.equal(await groupEditor.getByRole('combobox',{name:'Parent Group'}).count(),0);
  await createGroup();
  await beginGroup('Service Group','SG-LAB','Laboratory');
  for(const [field,code] of [['OP Income Account','GM-INCOME'],['IP Income Account','GM-INCOME'],
    ['OP Discount Account','GM-DISC'],['IP Discount Account','GM-DISC']]) {
    const select=groupEditor.getByLabel(field,{exact:true});
    assert.deepEqual(await select.locator('optgroup option').evaluateAll(options=>options.map(o=>o.value)),[ledgerIds[code]]);
    await select.selectOption(ledgerIds[code]);
  }
  await createGroup();
  await beginGroup('Service Group','SG-HAEM','Haematology');
  await groupEditor.getByRole('button',{name:'Open parent group tree'}).click();
  await groupEditor.getByRole('combobox',{name:'Parent Group'}).fill('Laboratory');
  await groupEditor.getByRole('option',{name:/Laboratory/}).click();
  assert.match(await groupEditor.getByLabel('OP Income Account',{exact:true}).locator('option').first().textContent(),/Inherit.*Lab Fee Income/);
  const child=await createGroup();
  await beginGroup('Drug Group','DG-ABX','Antibiotics');
  await createGroup();
  const filter=first.getByRole('radiogroup',{name:'Filter by group type'});
  await filter.getByRole('radio',{name:/^Drug Group/}).click();
  assert.equal(await groupTable.locator('[data-gmrow]').count(),1);
  await filter.getByRole('radio',{name:/^All/}).click();
  await first.getByRole('button',{name:'Edit Haematology',exact:true}).click();
  const groupEdit=first.getByRole('dialog',{name:'Modify Group'});
  await groupEdit.getByLabel('Group Name').fill('Haematology Lab');
  await groupEdit.getByRole('switch').click();
  await btn(groupEdit,'Save Group').click();
  await first.getByRole('status').getByText('Group updated',{exact:true}).waitFor();
  await tile(second,'Group Master').click();
  await second.getByLabel('Search code, name, path or ledger').fill('SG-HAEM');
  const independentRow=second.locator('[data-gmrow="'+child.id+'"]');
  await independentRow.getByText('Haematology Lab',{exact:true}).waitFor();
  await independentRow.getByText('Inactive',{exact:true}).waitFor();
  await first.reload();
  await groupTable.getByText('Haematology Lab',{exact:true}).waitFor();
  assert.equal(await groupTable.locator('[data-gmrow]').count(),4);
  await btn(second,'Back to Administration').click();
  await btn(first,'Back to Administration').click();
  await Promise.all([tile(first,'Service Center Master').click(),tile(second,'Service Center Master').click()]);
  await first.getByRole('button',{name:'Add service center'}).waitFor();
  const edit=first.getByRole('dialog');
  const create=async name=>{
    await btn(first,'Add service center').click();
    await edit.getByLabel('Service center code *').fill('SC-CHROME');
    await edit.getByLabel('Service center name *').fill(name);
    await edit.getByLabel('Service center area *',{exact:true}).selectOption('Radiology / Imaging');
    await edit.getByLabel('Location').fill('Block D');
    await btn(first,'Create service center').click();
  };
  const row=page=>page.getByRole('row').filter({hasText:'SC-CHROME'});
  await create('Imaging Demo Center');
  await row(first).waitFor();
  await second.getByLabel('Search service centers').fill('Block D');
  await row(second).waitFor();
  await create('Duplicate Demo Center');
  await edit.getByText(/This code already exists/).waitFor();
  await btn(first,'Cancel').click();
  await btn(row(first),'Edit').click();
  await edit.getByLabel('Location').fill('Ground floor annex');
  await btn(first,'Save changes').click();
  await row(first).getByText('Ground floor annex').waitFor();
  await row(first).getByRole('switch').press('Space');
  await row(first).getByText('Inactive',{exact:true}).waitFor();
  await second.reload();
  await row(second).getByText('Inactive',{exact:true}).waitFor();
  await row(second).getByRole('switch').click();
  await row(second).getByText('Active',{exact:true}).waitFor();
  if (process.env.HIS_ADMIN_SCREENSHOT) await second.screenshot({path:process.env.HIS_ADMIN_SCREENSHOT});
  const receptionist=await login('reception.one');
  await receptionist.getByText('Your staff role cannot view Administration masters.').waitFor();
  await btn(first,'Back to Administration').click();
  await tile(first,'Audit Log').click();
  await first.getByRole('textbox',{name:'Search user, module or event'}).fill('location changed');
  const location=first.getByRole('row').filter({hasText:'Location Block D → Ground floor annex'});
  await location.getByText('Location changed',{exact:true}).waitFor();
  const cells=await location.getByRole('cell').allTextContents();
  assert.equal(cells[1],'Demo IT Admin');
  assert.equal(cells[2],'Administration');
});
