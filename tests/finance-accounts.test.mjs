import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import test from 'node:test';
import { chromium } from 'playwright';
import { makeApp } from '../dist/server/app.js';
import { accountPermissions as permissions, features } from '../dist/server/features.js';
import { fixture, startLab } from '../scripts/saas-pilot/lab.mjs';
import { migrate } from '../scripts/prepare-db.mjs';

const endpoint='/api/v1/accounts';
const login=(identity,customer)=>identity+'@'+customer.slug+'.pilot.test';
const password=(identity,customer)=>customer.staffPasswords[identity+'@lifehis.test'];
const query=(client,sql,values)=>client.query(sql,values).then(r=>r.rows);
const send=(app,cookie,path,body,headers={})=>app.inject({
  method:body?'POST':'GET',url:endpoint+path,payload:body,headers:{...(cookie?{cookie}:{}),...headers},
});
const expected=(response,status)=>{
  assert.equal(response.statusCode,status,response.body);
  return response.json();
};
const groupInput=(code,name,parentId)=>({code,name,parentId,active:true});
async function signIn(app,customer,identity='it.admin') {
  const response=await app.inject({method:'POST',url:'/api/v1/auth/sign-in',
    payload:{login:login(identity,customer),password:password(identity,customer)}});
  expected(response,200);
  return response.headers['set-cookie'].split(';')[0];
}

async function browserSignIn(context,url,customer,identity='it.admin') {
  const page=await context.newPage();
  await page.goto(url+'/#accounts');
  await page.getByLabel('Staff username or email').fill(login(identity,customer));
  await page.getByLabel('Password',{exact:true}).fill(password(identity,customer));
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await page.getByRole('navigation',{name:'Hospital modules'}).waitFor();
  return page;
}

test('Finance Accounts through tenant routing, PostgreSQL and Chrome', {timeout:180000}, async t=>{
  const lab=await startLab();
  const apps=[];
  let browser;
  t.after(async()=>{
    try {await browser?.close();await Promise.all(apps.map(app=>app.close()));}
    finally {await lab.stop();}
  });
  const a=fixture('a'),b=fixture('b');
  const [pa,pb]=await Promise.all([lab.provision(a),lab.provision(b)]);
  const [dbA,dbB]=await Promise.all([lab.connect(a.database),lab.connect(b.database)]);
  const identities=['it.admin','it.reviewer','reception.one','master.viewer'];
  const tenancy={customers:[pa.route,pb.route],signingKey:randomBytes(32),maxPools:2,connectionsPerPool:3,
    memberships:Object.fromEntries([a,b].flatMap(customer=>identities.map(identity=>[login(identity,customer),customer.id])))};
  const app=await makeApp({tenancy,staticPath:resolve('web/dist'),logger:false});
  apps.push(app);
  await app.ready();

  let sa,sa2,sb,reader,asset,assetB,parent,nested,type,ledger;
  await t.test('managed migrations provision four protected histories and exactly four permanent roots',async()=>{
    assert.equal(pa.versions.migrationCount,18);
    assert.equal(pa.versions.auditedTables,29);
    const tables=['account_groups','account_types','ledgers','account_exports'];
    const coverage=await query(dbA,`SELECT table_name,count(*)::int AS n FROM information_schema.columns
      WHERE table_schema='his' AND table_name=ANY($1) AND column_name=ANY($2) GROUP BY table_name ORDER BY table_name`,
      [[...tables,...tables.map(name=>'z_'+name)],['created_user','created_date','created_time','updated_by_name','updated_date','updated_time','created_ip','updated_ip']]);
    assert.equal(coverage.length,8);
    assert.ok(coverage.every(row=>row.n===8));
    const roots=async()=>query(dbA,'SELECT id,root_kind,code FROM his.account_groups ORDER BY code');
    const before=await roots();
    assert.deepEqual(before.map(row=>row.root_kind).sort(),['asset','expense','income','liability']);
    assert.equal((await lab.provision(a)).action,'verified-existing');
    await migrate(dbA);
    assert.deepEqual(await roots(),before);
    const rootHistory=await query(dbA,'SELECT actor_id,operation,provenance FROM his.z_account_groups');
    assert.equal(rootHistory.length,4);
    assert.ok(rootHistory.every(row=>row.actor_id===null&&row.operation==='INSERT'));
    assert.equal((await query(dbA,'SELECT count(*)::int n FROM his.account_types'))[0].n,37);
    await assert.rejects(()=>dbA.query("UPDATE his.account_groups SET name='Altered' WHERE root_kind='asset'"),
      {constraint:'account_group_root_locked'});
    await assert.rejects(()=>dbA.query("INSERT INTO his.account_groups(code,name) VALUES ('NO-ROOT','Invalid root')"),
      {constraint:'account_group_root_shape'});
    const x=randomUUID(),y=randomUUID();
    await assert.rejects(()=>dbA.query(`INSERT INTO his.account_groups(id,parent_id,code,name) VALUES
      ($1,$2,'CYCLE-A','Cycle A'),($2,$1,'CYCLE-B','Cycle B')`,[x,y]),{constraint:'account_group_parent_exists'});
    asset=before.find(row=>row.root_kind==='asset').id;
    assetB=(await query(dbB,"SELECT id FROM his.account_groups WHERE root_kind='asset'"))[0].id;
    assert.notEqual(asset,assetB);
  });

  await t.test('new features default to denied, can be delegated, and use the signed hospital context',async()=>{
    assert.equal((await send(app,null,'/groups')).statusCode,401);
    sa=await signIn(app,a);
    sb=await signIn(app,b);
    reader=await signIn(app,a,'master.viewer');
    assert.equal((await send(app,reader,'/groups')).statusCode,403);
    assert.equal((await send(app,reader,'/ledgers')).statusCode,403);
    const admin=expected(await app.inject({url:'/api/v1/me',headers:{cookie:sa}}),200);
    const implemented=features.filter(module=>module.id!=='ip')
      .flatMap(module=>module.features.flatMap(feature=>feature.actions.map(action=>action.key)));
    assert.deepEqual([...admin.permissions].sort(),implemented.sort());
    const unauthorized=await app.inject({method:'POST',url:'/api/v1/admin/access/roles',
      headers:{cookie:reader},payload:{name:'Unauthorized Finance',description:'',active:true,permissions:[permissions.groupsView]}});
    assert.equal(unauthorized.statusCode,403,unauthorized.body);
    sa2=await signIn(app,a,'it.reviewer');
    const roles=expected(await app.inject({url:'/api/v1/admin/access',headers:{cookie:sa}}),200);
    assert.equal(roles.modules.find(m=>m.id==='finance').features.length,3);
    const accessRole=expected(await app.inject({method:'POST',url:'/api/v1/admin/access/roles',
      headers:{cookie:sa},payload:{name:'Finance Review',description:'Synthetic read-only role',active:true,
        permissions:[permissions.groupsView,permissions.ledgersView]}}),200);
    const reviewer=roles.employees.find(item=>item.id==='ADM01');
    assert.ok(reviewer);
    expected(await app.inject({method:'POST',url:'/api/v1/admin/access/mapping',
      headers:{cookie:sa},payload:{employeeId:reviewer.id,roleId:accessRole.id,assigned:true}}),200);
    reader=await signIn(app,a,'master.viewer');
    assert.equal((await send(app,reader,'/groups')).statusCode,200);
    assert.equal((await send(app,reader,'/ledgers')).statusCode,200);
    assert.equal((await send(app,reader,'/groups',groupInput('QA-NO','Denied Group',asset))).statusCode,403);
    assert.equal((await send(app,reader,'/types',{name:'Denied Type'})).statusCode,403);
    assert.equal((await send(app,sa,'/groups',groupInput('QA-X','Wrong hospital root',assetB))).statusCode,409);
    const branch=(await send(app,sa,'/groups',undefined,{'x-his-staff-context':b.id+'/MAIN/IT01'}));
    assert.equal(branch.statusCode,409);
    const forged=await send(app,sa,'/groups?tenantId='+b.id,undefined,{'x-tenant-id':b.id});
    assert.equal(expected(forged,200).groups.find(group=>group.rootKind==='asset').id,asset);
    assert.equal((await send(app,sa,'/groups',{...groupInput('QA-X','Forged',asset),tenantId:b.id})).statusCode,400);
  });

  await t.test('Administration groups and related audit entries stay in their own hospital database',async()=>{
    const path='/admin/groups';
    const sendAdmin=(cookie,route,body)=>app.inject({
      url:'/api/v1'+route,method:body?'POST':'GET',headers:{cookie},payload:body,
    });
    const input={code:'BG-ISOLATED',name:'Synthetic Radiology',gtype:'Billing Group',parentId:null,
      active:true,opInc:null,ipInc:null,opDisc:null,ipDisc:null};
    const savedA=expected(await sendAdmin(sa,path,input),201);
    assert.deepEqual(expected(await sendAdmin(sb,path),200).groups,[]);
    assert.equal((await sendAdmin(sb,path+'/'+savedA.id+'/edit',{...input,revision:0})).statusCode,404);
    const savedB=expected(await sendAdmin(sb,path,{...input,name:'Synthetic Radiology B'}),201);
    assert.notEqual(savedA.id,savedB.id);
    assert.deepEqual(expected(await sendAdmin(sa,path),200).groups.map(g=>g.id),[savedA.id]);
    const feed='/admin/audit?source=his.administration_groups';
    assert.deepEqual(expected(await sendAdmin(sa,feed),200).items.map(row=>row.record.id),[savedA.id]);
    assert.deepEqual(expected(await sendAdmin(sb,feed),200).items.map(row=>row.record.id),[savedB.id]);
  });

  await t.test('group hierarchy, stale edits and concurrent duplicates leave one audited record',async()=>{
    assert.equal((await send(app,sa,'/groups/'+asset+'/edit',{code:'AST',name:'Change system',active:true,revision:0})).statusCode,409);
    parent=expected(await send(app,sa,'/groups',groupInput('QA-ASSET','Current Assets',asset)),201);
    nested=expected(await send(app,sa2,'/groups',groupInput('QA-NEST','Cash Holdings',parent.id)),201);
    const results=await Promise.all([sa,sa2].map((s,index)=>send(app,s,'/groups',groupInput('qa-dupe','Concurrent subgroup '+index,parent.id))));
    assert.deepEqual(results.map(r=>r.statusCode).sort(),[201,409]);
    assert.equal(results.find(r=>r.statusCode===409).json().code,'ACCOUNT_CODE_EXISTS');
    assert.equal((await send(app,sa,'/groups',groupInput('QA-NAME',' cash HOLDINGS ',parent.id))).json().code,'ACCOUNT_NAME_EXISTS');
    assert.equal((await send(app,sb,'/groups/'+parent.id+'/edit',{code:parent.code,name:parent.name,active:true,revision:0})).statusCode,404);
    assert.equal((await send(app,sa,'/groups/'+parent.id+'/edit',{code:parent.code,name:parent.name,active:false,revision:0})).json().code,
      'ACCOUNT_GROUP_STATUS_CONFLICT');
    const input={code:nested.code,name:'Cash & Equivalents',active:true,revision:0};
    assert.equal((await send(app,sa,'/groups/'+parent.id+'/edit',{
      ...input,code:parent.code,name:parent.name,parentId:nested.id,
    })).json().code,'ACCOUNT_GROUP_CYCLE');
    const patch=expected(await send(app,sa,'/groups/'+nested.id+'/edit',{...input,parentId:asset,sort:24}),200);
    assert.equal(patch.parentId,asset);
    assert.equal(patch.sort,24);
    assert.equal(patch.revision,1);
    assert.equal((await send(app,sa2,'/groups/'+nested.id+'/edit',input)).json().code,'ACCOUNT_RECORD_CHANGED');
    const moves=[
      send(app,sa,'/groups/'+parent.id+'/edit',{...input,code:parent.code,name:parent.name,parentId:nested.id}),
      send(app,sa2,'/groups/'+nested.id+'/edit',{...input,revision:1,parentId:parent.id}),
    ];
    const outcomes=await Promise.all(moves);
    assert.deepEqual(outcomes.map(x=>x.statusCode).sort(),[200,409]);
    assert.equal(outcomes.find(x=>x.statusCode===409).json().code,'ACCOUNT_GROUP_CYCLE');
    nested=expected(await send(app,sa,'/groups'),200).groups.find(row=>row.id===nested.id);
    const history=await query(dbA,`SELECT operation,actor_id,facility_id,source_ip,request_id,prior->>'name' AS previous,after->>'name' AS current
      FROM his.z_account_groups WHERE record_id->>'id'=$1 ORDER BY event_id`,[nested.id]);
    assert.deepEqual(history.slice(0,2).map(({operation,previous,current})=>[operation,previous,current]),
      [['INSERT',null,'Cash Holdings'],['UPDATE','Cash Holdings','Cash & Equivalents']]);
    assert.ok(history.every(row=>row.actor_id&&row.facility_id==='MAIN'&&row.source_ip&&row.request_id));
    assert.equal((await query(dbA,"SELECT count(*)::int n FROM his.z_account_groups WHERE after->>'code'='QA-DUPE'"))[0].n,1);
  });

  await t.test('ledger type reuse, root and nested mapping, and lifecycle dependencies',async()=>{
    const ledgerGroup=expected(await send(app,sa,'/groups',groupInput('QA-LEDGER-PARENT','Ledger Test Group',asset)),201);
    const results=await Promise.all([send(app,sa,'/types',{name:'Cash  Account'}),send(app,sa2,'/types',{name:'cash account'})]);
    assert.deepEqual(results.map(r=>r.statusCode).sort(),[200,201]);
    assert.equal(results[0].json().id,results[1].json().id);
    type=results.find(result=>result.statusCode===201).json();
    const entry={code:'LED-ROOT',name:'Outpatient Petty Cash',groupId:asset,typeId:type.id,address:'Main reception',active:true};
    expected(await send(app,sa,'/ledgers',entry),201);
    ledger=expected(await send(app,sa2,'/ledgers',{...entry,code:'LED-NEST',name:'Pharmacy Petty Cash',groupId:ledgerGroup.id}),201);
    const chart=expected(await send(app,reader,'/ledgers'),200);
    assert.equal(chart.types.find(item=>item.id===type.id).name,type.name);
    assert.equal(chart.ledgers.find(item=>item.id===ledger.id).groupId,ledgerGroup.id);
    assert.deepEqual(expected(await send(app,sb,'/ledgers'),200).ledgers,[]);
    assert.equal((await send(app,sb,'/ledgers',{...entry,groupId:assetB})).json().code,'ACCOUNT_TYPE_UNAVAILABLE');
    assert.equal((await send(app,sa,'/ledgers',{...entry,code:'LED-OTHER',name:' outpatient petty cash '})).json().code,'ACCOUNT_NAME_EXISTS');
    const groupEdit={code:ledgerGroup.code,name:ledgerGroup.name,active:false,revision:ledgerGroup.revision};
    assert.equal((await send(app,sa,'/groups/'+ledgerGroup.id+'/edit',groupEdit)).json().code,'ACCOUNT_GROUP_STATUS_CONFLICT');
    const inactive=expected(await send(app,sa,'/ledgers/'+ledger.id+'/edit',{...entry,code:ledger.code,
      name:ledger.name,groupId:ledgerGroup.id,address:undefined,active:false,revision:0}),200);
    assert.equal(inactive.revision,1);
    assert.equal(inactive.address,'Main reception');
    expected(await send(app,sa,'/groups/'+ledgerGroup.id+'/edit',groupEdit),200);
    assert.equal((await send(app,sa,'/ledgers/'+ledger.id+'/edit',{...entry,code:ledger.code,name:ledger.name,
      groupId:ledgerGroup.id,revision:1})).json().code,'LEDGER_GROUP_INACTIVE');
    assert.equal((await query(dbA,'SELECT count(*)::int n FROM his.z_account_types'))[0].n,38);
    const events=await query(dbA,'SELECT operation,actor_id,facility_id FROM his.z_ledgers ORDER BY event_id');
    assert.deepEqual(events.map(event=>event.operation),['INSERT','INSERT','UPDATE']);
    assert.ok(events.every(event=>event.actor_id&&event.facility_id==='MAIN'));
    const runtime=await lab.connect(a.database,{user:a.principal,password:a.secret});
    await assert.rejects(()=>runtime.query('DELETE FROM his.z_ledgers'),{code:'42501'});
    await assert.rejects(()=>runtime.query("UPDATE his.account_groups SET parent_id=id WHERE root_kind='asset'"),{constraint:'account_group_root_locked'});
    await runtime.end();
  });

  await t.test('creation and deactivation race, deep tree and audit failure have safe outcomes',async()=>{
    const raceGroup=expected(await send(app,sa,'/groups',groupInput('QA-RACE','Race Parent',asset)),201);
    const operations=[
      send(app,sa,'/groups/'+raceGroup.id+'/edit',{code:raceGroup.code,name:raceGroup.name,active:false,revision:0}),
      send(app,sa2,'/ledgers',{code:'QA-RACE-LED',name:'Race Ledger',groupId:raceGroup.id,typeId:type.id,address:'',active:true}),
    ];
    const results=await Promise.all(operations);
    assert.equal(results.filter(res=>[200,201].includes(res.statusCode)).length,1,results.map(res=>res.body).join('\n'));
    assert.equal(results.filter(res=>res.statusCode===409).length,1);
    const violations=await query(dbA,`SELECT l.id FROM his.ledgers l JOIN his.account_groups g ON g.id=l.group_id WHERE l.active AND NOT g.active`);
    assert.deepEqual(violations,[]);
    let parentId=asset;
    for(let depth=1;depth<=75;depth++){
      [parentId]=(await query(dbA,'INSERT INTO his.account_groups(parent_id,code,name) VALUES($1,$2,$3) RETURNING id',
        [parentId,'DEPTH-'+depth,'Deep node '+depth])).map(row=>row.id);
    }
    const data=expected(await send(app,sa,'/ledgers'),200);
    assert.equal(data.groups.find(group=>group.code==='DEPTH-75').id,parentId);
    await dbA.query("ALTER TABLE his.z_account_groups ADD CONSTRAINT test_audit_failure CHECK (coalesce(after->>'code','') <> 'QA-ROLLBACK')");
    try {
      assert.equal((await send(app,sa,'/groups',groupInput('QA-ROLLBACK','Audit rollback',asset))).statusCode,500);
      assert.deepEqual(await query(dbA,"SELECT id FROM his.account_groups WHERE code='QA-ROLLBACK'"),[]);
    } finally {await dbA.query('ALTER TABLE his.z_account_groups DROP CONSTRAINT test_audit_failure');}
  });

  await t.test('Chrome creates both masters, renders the correct row labels and reloads in another session',async()=>{
    const url=await app.listen({host:'127.0.0.1',port:0});
    browser=await chromium.launch({executablePath:process.env.HIS_CHROME||'/usr/bin/google-chrome'});
    const context=await browser.newContext({viewport:{width:1649,height:929}});
    const reads=[];
    context.on('request',req=>{if(req.method()==='GET'&&new URL(req.url()).pathname.startsWith(endpoint+'/')) reads.push(req.url());});
    const page=await browserSignIn(context,url,a);
    page.setDefaultTimeout(8000);
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    const launcher=page.getByRole('list',{name:'Account masters'});
    const groupIcon=launcher.getByRole('link',{name:'Group Master',exact:true});
    const ledgerIcon=launcher.getByRole('link',{name:'Ledger Master',exact:true});
    await launcher.waitFor();
    assert.equal(await launcher.getByRole('link').count(),2);
    assert.deepEqual(reads,[]);
    await groupIcon.press('Enter');
    await page.getByRole('heading',{name:'Account Group Master',exact:true}).waitFor();
    assert.equal(new URL(page.url()).hash,'#accounts/groups');
    const menu=page.getByRole('navigation',{name:'Accounts',exact:true});
    assert.equal(await menu.getByRole('button',{name:'Group Master',exact:true}).getAttribute('aria-current'),'page');
    await page.getByLabel('Group Code').fill('QA-CHROME');
    await page.getByLabel('Group Name').fill('Browser Finance Group');
    await page.getByLabel('Report Sort Order').fill('27');
    await page.getByRole('button',{name:'Open group list'}).click();
    const picker=page.getByRole('combobox',{name:'Under (Parent Group)'});
    await picker.fill('DEPTH-75');
    await picker.press('ArrowDown');
    await picker.press('Enter');
    await page.getByRole('button',{name:'Save Group',exact:true}).click();
    await page.getByText('Group created.',{exact:true}).waitFor();
    await page.getByRole('searchbox',{name:'Search Groups Tree'}).fill('browser finance');
    await page.locator('[data-code=QA-CHROME][data-depth="77"]').waitFor();
    assert.ok(await page.locator('[data-code=DEPTH-75]').isVisible());
    await menu.getByRole('button',{name:'Ledger Master',exact:true}).click();
    await page.getByLabel('Ledger Name').waitFor();
    assert.equal(new URL(page.url()).hash,'#accounts/ledgers');
    await page.goBack();
    await page.getByLabel('Group Name').waitFor();
    await page.getByRole('link',{name:'Back to Accounts',exact:true}).click();
    await ledgerIcon.click();
    await page.getByLabel('Ledger Name').waitFor();
    await page.setViewportSize({width:1536,height:757});
    const ledgerForm=page.locator('[data-scroll="acc-lform"]');
    const formScroll=()=>ledgerForm.evaluate(el=>({
      overflow:getComputedStyle(el).overflowY,
      extraHeight:el.scrollHeight-el.clientHeight,
    }));
    assert.deepEqual(await formScroll(),{overflow:'visible',extraHeight:0});
    await page.getByLabel('Ledger Code').fill('QA-CHROME-L');
    await page.getByLabel('Ledger Name').fill('Browser Petty Cash');
    await page.getByRole('button',{name:'Add new account type',exact:true}).click();
    await page.getByLabel('Account type name').fill('Browser Cash');
    await page.getByLabel('Account type name').press('Enter');
    await page.getByText('Account type selected.',{exact:true}).waitFor();
    await page.getByRole('button',{name:'Open group list'}).click();
    const groups=page.getByRole('combobox',{name:'Under (Group)'});
    await groups.fill('Browser Finance Group');
    await page.getByRole('option',{name:/Browser Finance Group/}).click();
    await page.getByRole('checkbox',{name:'Main Ledger'}).check();
    await page.getByLabel('Report Sort Order').fill('35');
    await page.getByLabel('PAN Number').fill('ZZZZZ1234Z');
    await page.getByLabel('GST Number').fill('32ZZZZZ1234Z1Z5');
    await page.getByLabel('Bank Account Number').fill('000000000123');
    await page.getByRole('button',{name:'Save Ledger',exact:true}).click();
    await page.getByText('Required with a bank account',{exact:true}).waitFor();
    assert.deepEqual(await formScroll(),{overflow:'visible',extraHeight:0});
    await page.getByLabel('IFSC Code').fill('TEST0000001');
    await page.getByLabel('Address',{exact:true}).fill('Synthetic reception, floor 1');
    await page.getByRole('button',{name:'Save Ledger',exact:true}).click();
    await page.getByText('Ledger created.',{exact:true}).waitFor();
    const parentRow=page.locator('[data-code=QA-CHROME]');
    const ledgerRow=page.locator('[data-code=QA-CHROME-L]');
    assert.equal(await parentRow.getAttribute('data-kind'),'Group');
    assert.equal(await ledgerRow.getAttribute('data-kind'),'Ledger');
    assert.equal(await parentRow.locator('.account-kind').textContent(),'Group');
    assert.equal(await ledgerRow.locator('.account-type').textContent(),'Browser Cash');
    const weight=locator=>locator.locator('.account-node-name').evaluate(el=>Number(getComputedStyle(el).fontWeight));
    assert.ok(await weight(parentRow)>await weight(ledgerRow));
    for(const [label,extension] of [['PDF','pdf'],['Excel','xlsx']]) {
      const promised=page.waitForEvent('download');
      await page.getByRole('button',{name:'Export All Accounts ('+label+')',exact:true}).click();
      const download=await promised;
      const bytes=await readFile(await download.path());
      assert.ok(download.suggestedFilename().endsWith('.'+extension));
      assert.ok(bytes.subarray(0,4).equals(extension==='pdf'?Buffer.from('%PDF'):Buffer.from([80,75,3,4])));
      assert.ok(bytes.includes(Buffer.from('QA-CHROME-L')));
    }
    assert.deepEqual((await query(dbA,'SELECT format FROM his.account_exports ORDER BY created_at')).map(row=>row.format),['pdf','xlsx']);
    await page.setViewportSize({width:1024,height:768});
    assert.deepEqual(await formScroll(),{overflow:'visible',extraHeight:0});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),1024);
    await page.getByRole('link',{name:'Administration',exact:true}).click();
    await page.locator('aside [data-to="accounts"]').click();
    await launcher.waitFor();
    const independent=await browser.newContext();
    const review=await browserSignIn(independent,url,a,'master.viewer');
    await review.getByRole('list',{name:'Account masters'}).getByRole('link',{name:'Ledger Master',exact:true}).click();
    await review.getByRole('searchbox',{name:'Search Ledger Tree'}).waitFor();
    await review.reload();
    assert.equal(new URL(review.url()).hash,'#accounts/ledgers');
    await review.getByRole('searchbox',{name:'Search Ledger Tree'}).fill('QA-CHROME-L');
    await review.locator('[data-code=QA-CHROME-L]').waitFor();
    await review.locator('[data-code=QA-CHROME-L] button').click();
    assert.equal(await review.getByRole('button',{name:'Add new account type',exact:true}).isEnabled(),false);
    assert.equal(await review.getByLabel('PAN Number').inputValue(),'ZZZZZ1234Z');
    assert.equal(await review.getByRole('button',{name:'New Ledger',exact:true}).count(),0);
    const other=await browserSignIn(await browser.newContext(),url,b);
    await other.getByRole('list',{name:'Account masters'}).getByRole('link',{name:'Group Master',exact:true}).click();
    await other.getByRole('searchbox',{name:'Search Groups Tree'}).fill('QA-CHROME');
    await other.getByText(/Nothing matches/).waitFor();
    const dbRows=await query(dbA,"SELECT created_user,name,address,report_order,main_ledger,pan,gstin,bank_account,ifsc FROM his.ledgers WHERE code='QA-CHROME-L'");
    assert.deepEqual(dbRows.map(({name,address})=>[name,address]),[['Browser Petty Cash','Synthetic reception, floor 1']]);
    assert.ok(dbRows[0].created_user);
    assert.deepEqual([dbRows[0].report_order,dbRows[0].main_ledger,dbRows[0].pan,dbRows[0].gstin,dbRows[0].bank_account,dbRows[0].ifsc],
      [35,true,'ZZZZZ1234Z','32ZZZZZ1234Z1Z5','000000000123','TEST0000001']);
    assert.ok((await query(dbA,"SELECT after FROM his.z_ledgers WHERE after->>'code'='QA-CHROME-L'"))
      .every(({after})=>!('pan' in after)&&!('bank_account' in after)));
    assert.deepEqual(errors,[]);
  });

  await t.test('revocation is immediate and the single-database configuration still serves Accounts',async()=>{
    await dbA.query('DELETE FROM his.role_permissions WHERE role_id=(SELECT id FROM his.roles WHERE name=$1) AND permission=$2',
      ['Finance Review',permissions.groupsView]);
    assert.equal((await send(app,reader,'/groups')).statusCode,403);
    const url='http://127.0.0.1:'+app.server.address().port;
    const reviewer=await browserSignIn(await browser.newContext(),url,a,'master.viewer');
    const choices=reviewer.getByRole('list',{name:'Account masters'}).getByRole('link');
    assert.deepEqual(await choices.allTextContents().then(items=>items.map(item=>item.trim())),['Ledger Master']);
    await reviewer.goto(url+'/#accounts/groups');
    await reviewer.getByRole('alert').getByText('Your staff role cannot access this master.',{exact:true}).waitFor();
    const single=await makeApp({databaseUrl:pa.route.connectionString,logger:false});
    apps.push(single);
    const session=await signIn(single,a);
    assert.equal(expected(await send(single,session,'/groups'),200).groups.some(group=>group.code==='QA-CHROME'),true);
  });
});
