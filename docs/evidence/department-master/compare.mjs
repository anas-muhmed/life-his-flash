import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright';

const demo=process.env.HIS_DEMO_URL||'http://127.0.0.1:4176';
const original=process.env.HIS_REFERENCE_HTML||join(homedir(),'Downloads/lifehisflash9/LIFE-HIS-Flash (9).html');
const file=new URL('../../../../work/lifehis-slice1/department-demo/credentials.json',import.meta.url);
const credentials=JSON.parse(await readFile(file,'utf8'));
const chrome=await chromium.launch({executablePath:process.env.HIS_CHROME||'/usr/bin/google-chrome'});
console.log('Chrome '+chrome.version());
try {
  for(const [width,height] of [[1649,929],[1024,768]]) {
    const measurements=[];
    for(const [kind,url] of [['reference',pathToFileURL(original).href],['connected',demo+'/']]) {
      const page=await chrome.newPage({viewport:{width,height}});
      await page.goto(url+'#admin');
      if(kind==='connected') {
        const email='it.admin@lifehis.test';
        await page.getByLabel('Staff email').fill(email);
        await page.getByLabel('Password').fill(credentials.staff[email]);
        await page.getByRole('button',{name:'Sign in',exact:true}).click();
      }
      await page.locator('[data-path="S.adm.tab"][data-val="Department Master"]').click();
      const add=page.getByRole('button',{name:'Add department',exact:true});
      await add.waitFor();
      if(kind==='connected') await page.getByText('General Medicine',{exact:true}).waitFor();
      await page.evaluate(()=>document.fonts.ready);
      const cards=await page.locator('[data-path="S.adm.tab"]').evaluateAll(nodes=>nodes.map(n=>Math.round(n.getBoundingClientRect().top)));
      if(width===1649) await page.screenshot({path:new URL(kind+'-department.png',import.meta.url).pathname});
      await add.click();
      const fields=await page.locator('[data-bind^="S.form."]').evaluateAll(nodes=>nodes.map(n=>n.dataset.bind));
      if(width===1649) await page.screenshot({path:new URL(kind+'-department-modal.png',import.meta.url).pathname});
      measurements.push({cards:cards.length,cardRows:new Set(cards).size,fields});
      await page.context().close();
    }
    assert.deepEqual(...measurements);
    console.log(JSON.stringify({viewport:[width,height],both:measurements[0]}));
  }
} finally {await chrome.close();}
