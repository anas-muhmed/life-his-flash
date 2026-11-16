import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { chromium } from 'playwright';
import { startLocal } from '../scripts/local-runtime.mjs';

test('staff browser registration, handoffs and search persist across isolated sessions', {timeout:120_000}, async t => {
  const run=await startLocal();
  t.after(()=>run.stop());
  const browser=await chromium.launch({executablePath:process.env.HIS_CHROME || '/usr/bin/google-chrome',headless:true});
  t.after(()=>browser.close());
  const errors=[];
  const external=[];
  const shots=process.env.HIS_BROWSER_EVIDENCE;
  if (shots) await mkdir(shots,{recursive:true});

  async function staffPage(alias, route='op') {
    const context=await browser.newContext({viewport:{width:1440,height:1000},timezoneId:'Asia/Kolkata'});
    const page=await context.newPage();
    page.on('pageerror',error=>errors.push(error.message));
    page.on('request',request=>{
      if (!request.url().startsWith(run.url)) external.push(new URL(request.url()).origin);
    });
    await page.goto(run.url+'/#'+route);
    await page.getByRole('heading',{name:'Staff sign-in'}).waitFor();
    await page.getByLabel('Staff email').fill(alias+'@lifehis.test');
    await page.getByLabel('Password').fill(run.staff[alias+'@lifehis.test']);
    await page.getByRole('button',{name:'Sign in',exact:true}).click();
    await page.getByRole('navigation',{name:'Hospital modules'}).waitFor();
    return page;
  }
  async function writeShot(page,name){
    if (shots) await page.screenshot({path:resolve(shots,name+'.png'),animations:'disabled'});
  }

  const first=await staffPage('reception.one');
  await first.getByRole('heading',{name:'Patient details',exact:true}).waitFor();
  await first.evaluate(()=>document.fonts.ready);
  await writeShot(first,'registration');
  assert.equal(await first.getByRole('button',{name:'Link ABHA & auto-fill'}).isEnabled(),false);
  await first.getByLabel('Mobile number *',{exact:true}).fill('0000000001');
  await first.getByText('An existing patient uses this mobile number. Verify identity before registering.').waitFor();
  await first.getByLabel('Mobile number *',{exact:true}).fill('0000000066');
  await first.getByLabel('First name *',{exact:true}).fill('Nila');
  await first.getByLabel('Last name',{exact:true}).fill('Synthetic');
  await first.getByLabel('Age *',{exact:true}).fill('38');
  await first.getByLabel('Date of birth',{exact:true}).fill('29/02/2026');
  await first.getByRole('button',{name:'Register & generate token'}).click();
  await first.getByText(/Enter a valid calendar date/).waitFor();
  await first.getByLabel('Date of birth',{exact:true}).fill('01/01/1988');
  await first.getByLabel('Department',{exact:true}).selectOption('D01');
  await first.getByText('Dr. Neha Demo',{exact:true}).waitFor();
  const posted=first.waitForResponse(r=>r.url().endsWith('/patients/registrations')&&r.status()===201);
  await first.getByRole('button',{name:'Register & generate token'}).click();
  const saved=await (await posted).json();
  await first.getByRole('heading',{name:'Patient registered'}).waitFor();
  await first.getByText(saved.token.code,{exact:true}).first().waitFor();
  await writeShot(first,'registered');
  await first.getByRole('button',{name:'Print token',exact:true}).click();
  await first.getByRole('heading',{name:'Token slip preview'}).waitFor();
  await first.locator('#print-slip').getByText(saved.token.code,{exact:true}).waitFor();
  await first.getByRole('button',{name:'Close',exact:true}).click();
  await first.getByRole('button',{name:/Collect .* in OP Billing/}).click();
  await first.getByText('Unposted',{exact:true}).waitFor();

  await first.reload();
  await first.getByLabel('Search patient, UHID or mobile').fill(saved.patient.uhid);
  await first.getByText('Nila Synthetic',{exact:true}).waitFor();
  await first.getByRole('button',{name:'View patient'}).click();
  await first.getByRole('heading',{name:'Nila Synthetic'}).waitFor();
  await first.getByRole('button',{name:'Close',exact:true}).click();

  const second=await staffPage('reception.two');
  await second.getByLabel('Search patient, UHID or mobile').fill('00000 00066');
  await second.getByText('Nila Synthetic',{exact:true}).waitFor();
  await second.getByRole('button',{name:'Token Queue',exact:true}).click();
  await second.getByRole('cell',{name:saved.token.code,exact:true}).waitFor();
  await writeShot(second,'token-queue');

  const other=await staffPage('branch.reception');
  await other.getByLabel('Search patient, UHID or mobile').fill(saved.patient.uhid);
  await other.getByText('No patient matches.',{exact:true}).waitFor();

  const observer=await staffPage('queue.viewer');
  await observer.getByRole('cell',{name:saved.token.code,exact:true}).waitFor();
  assert.equal(await observer.getByRole('button',{name:'OP Registration',exact:true}).isEnabled(),false);
  assert.equal(await observer.getByLabel('Search patient, UHID or mobile').count(),0);
  const denied=await observer.request.post(run.url+'/api/v1/patients/registrations',{
    headers:{'idempotency-key':crypto.randomUUID()},
    data:{firstName:'Denied',lastName:'Fixture',mobile:'0000000044',age:33,sex:'Other',
      address:'',category:'General',departmentId:'D02',consultantId:'DR01',visitMode:'Walk-in'},
  });
  assert.equal(denied.status(),403);

  const reviewer=await staffPage('master.viewer','admin');
  await reviewer.getByRole('heading',{name:'Service & tariff master'}).waitFor();
  await reviewer.getByRole('cell',{name:'CON001',exact:true}).waitFor();

  // Drop the first response after PostgreSQL commits, then retry from the same tab after a reload.
  const fillRetryForm=async()=>{
    await other.getByLabel('Mobile number *',{exact:true}).fill('0000000088');
    await other.getByLabel('First name *',{exact:true}).fill('Lost Reply');
    await other.getByLabel('Last name',{exact:true}).fill('Synthetic');
    await other.getByLabel('Age *',{exact:true}).fill('44');
  };
  let lostResponse;
  const writePath='**/api/v1/patients/registrations';
  await other.route(writePath,async route=>{
    const response=await route.fetch();
    lostResponse={status:response.status(), registration:await response.json()};
    await route.abort('failed');
  },{times:1});
  await fillRetryForm();
  await other.getByRole('button',{name:'Register & generate token'}).click();
  await other.getByText(/The server could not be reached/).waitFor();
  assert.equal(lostResponse.status,201);
  await other.reload();
  await fillRetryForm();
  const replay=other.waitForResponse(r=>r.url().endsWith('/patients/registrations')&&r.status()===200);
  await other.getByRole('button',{name:'Register & generate token'}).click();
  assert.deepEqual(await (await replay).json(),lostResponse.registration);
  await other.getByRole('heading',{name:'Patient registered'}).waitFor();
  const { count }=(await run.admin.query("SELECT count(*)::int AS count FROM his.patients WHERE mobile='0000000088'")).rows[0];
  assert.equal(count,1);

  const row=(await run.admin.query(`SELECT p.birth_date::text AS birth_date, e.consultant_id,t.code FROM his.patients p
    JOIN his.encounters e ON e.patient_id=p.id
    JOIN his.op_visits v ON v.encounter_id=e.id JOIN his.op_tokens t ON t.visit_id=v.id
    WHERE p.id=$1`,[saved.patient.id])).rows[0];
  assert.deepEqual(row,{birth_date:'1988-01-01',consultant_id:'DR02',code:saved.token.code});

  assert.deepEqual(errors,[]);
  assert.deepEqual(external,[]);
  const reference=await readFile(new URL('../reference/LIFE-HIS-Flash (9).html',import.meta.url));
  assert.equal(createHash('sha256').update(reference).digest('hex'),'2653117d3b518af4aaeb8ae954b38d4ab0924faa5f7b2e503534772739373127');
  t.diagnostic('Chrome '+browser.version()+' · 1440×1000 · five isolated staff profiles · zero page errors/external requests.');
});
