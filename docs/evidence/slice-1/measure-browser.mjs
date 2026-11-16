import { performance } from 'node:perf_hooks';
import { resolve } from 'node:path';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { startLocal } from '../../../scripts/local-runtime.mjs';

const run = await startLocal();
let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.HIS_CHROME || '/usr/bin/google-chrome', headless: true });
  const repetitions = [];
  for (let i = 0; i < 3; i++) {
    const context = await browser.newContext({ viewport: { width: 1440,height:1000 }, timezoneId: 'Asia/Kolkata' });
    try {
      const page = await context.newPage();
      let start = performance.now();
      await page.goto(run.url + '/#op', { waitUntil: 'load' });
      await page.getByRole('heading', { name: 'Staff sign-in' }).waitFor();
      const navigationToSignInMs = performance.now() - start;
      const login='reception.one@lifehis.test';
      await page.getByLabel('Staff email').fill(login);
      await page.getByLabel('Password').fill(run.staff[login]);
      start = performance.now();
      await page.getByRole('button',{ name:'Sign in',exact:true }).click();
      await page.getByRole('heading',{ name:'Patient details' }).waitFor();
      await page.evaluate(() => document.fonts.ready);
      const signInToFormMs=performance.now()-start;
      const assets=await page.evaluate(() => performance.getEntriesByType('resource')
        .filter(entry => new URL(entry.name).pathname.startsWith('/assets/'))
        .map(entry=>({file: new URL(entry.name).pathname.split('/').at(-1), transferBytes:entry.transferSize, responseBytes:entry.encodedBodySize})));

      await page.getByLabel('Mobile number *',{ exact:true }).fill('000000023'+i);
      await page.getByLabel('First name *',{ exact:true }).fill('Browser Baseline');
      await page.getByLabel('Last name',{ exact:true }).fill('Fixture '+i);
      await page.getByLabel('Age *',{ exact:true }).fill('31');
      const posted=page.waitForResponse(r=>r.url().endsWith('/patients/registrations')&&r.status()===201);
      start=performance.now();
      await page.getByRole('button',{ name:'Register & generate token' }).click();
      await page.getByRole('heading',{ name:'Patient registered' }).waitFor();
      const submitToConfirmationMs=performance.now()-start;
      const saved=await (await posted).json();
      await page.reload();
      start=performance.now();
      await page.getByLabel('Search patient, UHID or mobile').fill(saved.patient.uhid);
      await page.getByText('Browser Baseline Fixture '+i,{exact:true}).waitFor();
      const searchFillToVisibleMs=performance.now()-start;
      repetitions.push({ navigationToSignInMs, signInToFormMs, submitToConfirmationMs, searchFillToVisibleMs, assets });
    } finally { await context.close(); }
  }
  const dir=resolve(process.env.HIS_BROWSER_EVIDENCE ?? '../work/lifehis-slice1/browser-metrics');
  await mkdir(dir,{recursive:true});
  await writeFile(resolve(dir,'browser-timings.json'),JSON.stringify({
    chrome:browser.version(),viewport:[1440,1000], node:process.version,
    fixture:'Fresh browser contexts and one local synthetic database with built-in fixture patients',
    method:'Playwright action-to-visible wall times include locator/harness overhead and search debounce. Asset transfer counters come from PerformanceResourceTiming.',
    repetitions,
  },null,2)+'\n');
  console.log('Three browser timing repetitions saved.');
} finally { try { await browser?.close(); } finally { await run.stop(); } }
