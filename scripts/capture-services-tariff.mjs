import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright';

const url='http://127.0.0.1:4183';
const source=pathToFileURL(resolve('reference/LIFE-HIS-Flash (18).html')).href;
const stage=process.env.HIS_CATALOGUE_CAPTURE;
if(stage && !['before','after'].includes(stage)) throw new Error('Use before or after for the capture stage.');
const evidence=resolve('docs/evidence/services-tariff',stage?'refinement':'');
await mkdir(evidence,{recursive:true});
const password=(await readFile('.finance-preview/demo-password','utf8')).trim();
const browser=await chromium.launch({executablePath:process.env.HIS_CHROME||'/usr/bin/google-chrome'});
const metrics=[];
try {
  for(const viewport of [{width:1920,height:940},{width:1366,height:768}]) {
    for(const variant of stage?['connected']:['v18','connected']) {
      const page=await browser.newPage({viewport,deviceScaleFactor:1});
      if(variant==='v18') await page.goto(source+'#admin');
      else {
        await page.goto(url+'/#admin');
        await page.getByLabel('Staff username or email').fill('it-admin');
        await page.getByLabel('Password',{exact:true}).fill(password);
        await page.getByRole('button',{name:'Sign in',exact:true}).click();
      }
      await page.locator('[data-adm-tile="Services & Tariff Master"]').click();
      await page.getByRole('button',{name:'Add service',exact:variant==='v18'}).waitFor();
      await page.evaluate(()=>document.fonts.ready);
      const table=variant==='v18'?page.locator('main table').first():page.locator('.service-table');
      await table.locator('tbody tr').first().waitFor();
      const measurement=await table.evaluate(el=>{
        const header=el.tHead.getBoundingClientRect();
        const rects=[...el.tBodies[0].rows].map(row=>row.getBoundingClientRect());
        let top=Math.max(0,header.bottom),bottom=innerHeight,horizontalScroll=false;
        for(let owner=el.parentElement;owner;owner=owner.parentElement) {
          const style=getComputedStyle(owner),box=owner.getBoundingClientRect();
          if(['auto','scroll','hidden','clip'].includes(style.overflowY)) {
            top=Math.max(top,box.top);
            bottom=Math.min(bottom,box.top+owner.clientHeight);
          }
          if(['auto','scroll'].includes(style.overflowX)&&owner.scrollWidth>owner.clientWidth+1) horizontalScroll=true;
        }
        return {width:innerWidth,height:innerHeight,devicePixelRatio,visualScale:visualViewport.scale,
          firstRowHeights:rects.slice(0,8).map(r=>Math.round(r.height*100)/100),
          visibleRows:rects.filter(r=>r.top>=top-.5&&r.bottom<=bottom+.5).length,
          catalogueHeight:Math.round(bottom-top),horizontalScroll,documentOverflow:document.documentElement.scrollWidth>innerWidth};
      });
      metrics.push({variant,...measurement});
      await page.screenshot({path:`${evidence}/${stage??variant}-${viewport.width}.png`});
      if(variant==='connected') {
        if(stage==='after') {
          assert.equal(measurement.horizontalScroll,false);
          assert.equal(measurement.documentOverflow,false);
          assert.ok(await table.locator('.service-category').evaluateAll(chips=>chips.every(chip=>chip.scrollWidth<=chip.clientWidth+1)));
          const {measurements}=JSON.parse(await readFile(evidence+'/before-metrics.json','utf8'));
          assert.ok(measurement.visibleRows>=measurements.find(m=>m.width===viewport.width).visibleRows);
          const main=page.locator('[data-scroll="main"]');
          await main.evaluate(el=>{el.scrollTop=400;});
          await page.waitForFunction(()=>Math.abs(document.querySelector('.service-table th').getBoundingClientRect().top-
            document.querySelector('[data-scroll="main"]').getBoundingClientRect().top)<2);
          await main.evaluate(el=>{el.scrollTop=0;});
          const initialResults=await page.locator('.service-footer [role=status]').textContent();
          const all=page.getByRole('radio',{name:'All Services',exact:true});
          await all.focus();
          await all.press('ArrowRight');
          const consultation=page.getByRole('radio',{name:'Consultation Services',exact:true});
          await page.getByRole('status').filter({hasText:'of 6 services'}).waitFor();
          assert.equal(await consultation.isChecked(),true);
          await all.check();
          await page.locator('.service-footer [role=status]').filter({hasText:initialResults}).waitFor();
          const edit=table.locator('[data-service-edit]').first();
          await edit.click();
          await page.getByRole('dialog',{name:'Edit service'}).getByRole('button',{name:'Cancel',exact:true}).click();
        }
        const optionLabels=['Consultation Services','Lab Services','Surgeries','Radiology Services','General Services','Package Services'];
        await page.getByRole('button',{name:/Add service/}).click();
        const form=page.getByRole('dialog',{name:'Add service'});
        assert.deepEqual((await form.getByLabel('Service classification *').locator('option').allTextContents()).slice(1),optionLabels);
        if(!stage) await page.screenshot({path:`${evidence}/form-${viewport.width}.png`});
        await form.getByRole('button',{name:'Cancel',exact:true}).click();
        await page.getByRole('radio',{name:'Lab Services',exact:true}).click();
        await page.getByRole('status').filter({hasText:'of 6 services'}).waitFor();
        assert.equal(await table.locator('tbody tr[data-service-row]').count(),6);
        const departments=page.getByLabel('Filter by department');
        await departments.selectOption({label:'Demo A Diagnostic Support'});
        await page.getByRole('searchbox',{name:'Search services'}).fill('peripheral smear');
        await page.getByRole('status').filter({hasText:'of 1 services'}).waitFor();
        assert.equal(await table.locator('[data-service-row]').count(),1);
        await page.getByLabel('Filter by status').selectOption('true');
        await page.getByText('No services match these filters.',{exact:true}).waitFor();
      }
      await page.close();
    }
  }
  await writeFile(evidence+'/'+(stage?stage+'-':'')+'metrics.json',JSON.stringify({browser:browser.version(),measurements:metrics},null,2)+'\n');
  console.log(JSON.stringify(metrics,null,2));
} finally {
  await browser.close();
}
