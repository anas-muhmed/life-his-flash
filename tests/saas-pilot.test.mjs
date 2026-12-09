import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { access,cp,mkdtemp,stat,unlink,writeFile } from 'node:fs/promises';
import { join,resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { makeApp } from '../dist/server/app.js';
import { Database } from '../dist/server/db.js';
import { TenantAccess } from '../dist/server/tenancy/access.js';
import { TenantPools } from '../dist/server/tenancy/pools.js';
import { fixture,startLab } from '../scripts/saas-pilot/lab.mjs';
import { migrate, seed } from '../scripts/prepare-db.mjs';

const sharedPatient='e0000000-0000-4000-8000-000000000001';
const uniqueA='e0000000-0000-4000-8000-000000000234';
const uniqueB='e0000000-0000-4000-8000-000000000235';
const alias=(kind,letter)=>kind+'@'+letter+'.pilot.test';
const row=async (db,sql,params)=> (await db.query(sql,params)).rows[0];
const hasCode=(data,name)=>data.items.some(item=>item.code===name);
const pathPrefix='/api/v1';
const idle=async(predicate)=>{
  for(let retries=0;retries<60;retries++){
    if(await predicate()) return;
    await delay(25);
  }
  assert.fail('Timed out waiting for idle pool cleanup.');
};

async function signIn(app,customer,kind='it.admin',overrides={}) {
  const login=alias(kind,customer.slug);
  const result=await app.inject({method:'POST',url:pathPrefix+'/auth/sign-in',payload:{
    login,password:customer.staffPasswords[kind+'@lifehis.test'],...overrides,
  }});
  assert.equal(result.statusCode,200,result.body);
  return {cookie:result.headers['set-cookie'].split(';')[0],staff:result.json()};
}
const send=(app,session,path,{method='GET',body,headers={}}={})=>app.inject({
  method,url:pathPrefix+path,payload:body,headers:{...(session?{cookie:session.cookie}:{}),...headers},
});

test('synthetic two-hospital integration uses the existing LIFE HIS workflows', {timeout:180000}, async t=>{
  const lab=await startLab();
  const apps=[];
  let browser;
  t.after(async()=>{
    try { await browser?.close(); await Promise.all(apps.map(app=>app.close())); }
    finally {await lab.stop();}
  });
  const a=fixture('a'), b=fixture('b');
  const [pa,pb]=await Promise.all([lab.provision(a),lab.provision(b)]);
  const ca=await lab.connect(a.database), cb=await lab.connect(b.database);
  const memberships=Object.fromEntries([a,b].flatMap(c=>['it.admin','reception.one','branch.it']
    .map(kind=>[alias(kind,c.slug),c.id])));
  const registered=Array.from({length:48},(_,i)=>({
    id:'d0000000-0000-4000-8000-'+String(i+1).padStart(12,'0'),
    database:'pilot_idle_'+i,principal:'pilot_idle_role_'+i,connectionString:'postgresql://127.0.0.1:1/postgres',
    enabled:i!==0,
  }));
  memberships['disabled@pilot.test']=registered[0].id;
  const config={customers:[pa.route,pb.route,...registered],memberships,signingKey:randomBytes(32),maxPools:2,connectionsPerPool:2,idleMs:8000};
  const make=async tenancy=>{
    const app=await makeApp({tenancy,staticPath:resolve('web/dist'),logger:false});
    await app.ready();
    apps.push(app);
    return app;
  };
  const tenantBackends=async()=> (await lab.admin.query(`SELECT datname,pid FROM pg_stat_activity
    WHERE application_name='lifehis-saas-pilot' ORDER BY datname,pid`)).rows;
  const app=await make(config);
  let sa,sb,deptA,deptB;

  await t.test('versioned provisioning, separate ownership, no foreign CONNECT and partial state',async()=>{
    for(const result of [pa,pb]){
      assert.equal(result.action,'created');
      assert.deepEqual(result.versions,{migrationCount:23,latest:'023_tariff_group_comparison.sql',auditedTables:36});
    }
    for(const database of [ca,cb]) {
      const {rows}=await database.query('SELECT filename FROM public.his_migrations ORDER BY applied_at, filename');
      assert.deepEqual(rows.map(row=>row.filename.slice(0,3)),Array.from({length:23},(_,i)=>String(i+1).padStart(3,'0')));
    }
    assert.equal((await lab.provision(a)).action,'verified-existing');
    await lab.admin.query('GRANT CONNECT ON DATABASE '+b.database+' TO '+a.principal);
    try {await assert.rejects(()=>lab.provision(a),/during runtime-check/);}
    finally {await lab.admin.query('REVOKE CONNECT ON DATABASE '+b.database+' FROM '+a.principal);}
    for(const [mine,other] of [[a,b],[b,a]]){
      const credentials={user:mine.principal,password:mine.secret};
      await assert.rejects(()=>lab.connect(other.database,credentials),{code:'42501'});
      await assert.rejects(()=>lab.connect('postgres',credentials),{code:'42501'});
      const runtime=await lab.connect(mine.database,credentials);
      try {
        await assert.rejects(()=>runtime.query('SELECT * FROM '+other.database+'.his.patients'),{code:'0A000'});
        await assert.rejects(()=>runtime.query('DELETE FROM his.z_departments'),{code:'42501'});
        await assert.rejects(()=>runtime.query('UPDATE public.lifehis_customer_identity SET ready=false'),{code:'42501'});
        await assert.rejects(()=>runtime.query('SET ROLE '+mine.database+'_owner'),{code:'42501'});
        const tables=await row(runtime,`SELECT count(*)::int AS n FROM information_schema.columns
          WHERE table_schema='his' AND table_name='departments' AND column_name=ANY($1)`,
          [['created_user','created_date','created_time','created_ip','updated_by_name','updated_date','updated_time','updated_ip']]);
        assert.equal(tables.n,8);
      } finally {await runtime.end();}
    }
    const denied=await row(lab.admin,`SELECT count(*)::int AS n
      FROM pg_database, LATERAL aclexplode(coalesce(datacl,acldefault('d',datdba))) acl
      WHERE datname IN ($1,$2) AND acl.grantee=0 AND acl.privilege_type='CONNECT'`,[a.database,b.database]);
    assert.equal(denied.n,0);
    await lab.admin.query('CREATE ROLE pilot_partial_runtime NOLOGIN');
    await assert.rejects(()=>lab.provision({...a,
      id:'a0000000-0000-4000-8000-000000000003',database:'pilot_partial',principal:'pilot_partial_runtime',
    }),/PARTIAL_PROVISIONING/);
    assert.equal((await row(lab.admin,"SELECT count(*)::int AS n FROM pg_database WHERE datname='pilot_partial'")).n,0);
  });

  await t.test('lazy pools and trusted sign-in, stale tab and forged customer selectors',async()=>{
    assert.equal((await app.inject('/ready')).json().scope,'router');
    assert.equal((await send(app,null,'/me')).statusCode,401);
    const forgedLogin=await send(app,null,'/auth/sign-in',{method:'POST',body:{
      login:alias('it.admin','a'),password:a.staffPasswords['it.admin@lifehis.test'],tenantId:b.id,
    }});
    assert.equal(forgedLogin.statusCode,400);
    for(const login of ['unknown@pilot.test','disabled@pilot.test']){
      assert.equal((await send(app,null,'/auth/sign-in',{method:'POST',body:{login,password:'synthetic'}})).statusCode,401);
    }
    assert.deepEqual(await tenantBackends(),[]);
    sa=await signIn(app,a);
    assert.equal(sa.staff.tenantId,a.id);
    const first=await tenantBackends();
    assert.equal(first.length,1);
    assert.equal(first[0].datname,a.database);
    assert.equal((await send(app,sa,'/me',{headers:{'x-tenant-id':b.id}})).json().tenantId,a.id);
    assert.deepEqual(await tenantBackends(),first);
    const forged={cookie:sa.cookie.replace(a.id,b.id)};
    assert.equal((await send(app,forged,'/me')).statusCode,401);
    const bPassword=a.staffPasswords['it.admin@lifehis.test'];
    assert.equal((await send(app,null,'/auth/sign-in',{method:'POST',body:{login:alias('it.admin','b'),password:bPassword}})).statusCode,401);
    sb=await signIn(app,b);
    assert.equal(sb.staff.tenantId,b.id);
    assert.equal(sa.staff.id,sb.staff.id);
    assert.equal(sa.staff.facilityId,sb.staff.facilityId);
    const stale=await send(app,sb,'/admin/departments',{headers:{'x-his-staff-context':a.id+'/MAIN/'+sa.staff.id}});
    assert.equal(stale.statusCode,409);
  });

  await t.test('equal patient IDs, concurrent application routes and facility-scoped Administration',async()=>{
    const [aa,bb]=await Promise.all([signIn(app,a,'reception.one'),signIn(app,b,'reception.one')]);
    const mixed=await Promise.all(Array.from({length:40},(_,i)=>{
      const session=i%2?aa:bb;
      return send(app,session,'/patients/'+sharedPatient+'?tenantId='+(i%2?b.id:a.id)).then(response=>{
        assert.equal(response.statusCode,200,response.body);
        assert.equal(response.json().name,(i%2?a:b).hospitalName+' Synthetic');
        assert.equal(response.json().uhid,'LH-00-91000');
      });
    }));
    assert.equal(mixed.length,40);
    const counts=await tenantBackends();
    assert.ok(counts.length<=4);
    assert.ok(counts.every(connection=>[a.database,b.database].includes(connection.datname)));
    t.diagnostic('Observed '+counts.length+' runtime backends across 2 databases during 40 interleaved requests.');
    for(const [db,owner,visitor,id,name] of [[ca,aa,bb,uniqueA,'Hospital A Only'],[cb,bb,aa,uniqueB,'Hospital B Only']]){
      await db.query(`INSERT INTO his.patients(id,facility_id,uhid,first_name,last_name,mobile,age_years,age_as_of,sex,category)
        VALUES ($1,'MAIN','LH-00-91001',$2,'','0000000003',30,'2026-01-01','Other','General')`,[id,name]);
      assert.equal((await send(app,visitor,'/patients/'+id)).statusCode,404);
      assert.equal((await send(app,owner,'/patients/'+id)).json().name,name);
    }
    const create=async(session,code,name)=>{
      const response=await send(app,session,'/admin/departments');
      assert.equal(response.statusCode,200,response.body);
      const {centers}=response.json();
      const payload={code,name,type:'Clinical',scId:centers.find(center=>center.active).id,hod:'Synthetic HOD',active:true};
      const result=await send(app,session,'/admin/departments',{method:'POST',body:payload});
      assert.equal(result.statusCode,201,result.body);
      return {record:result.json(),payload};
    };
    deptA=await create(sa,'PILOT-A','Hospital A Department');
    deptB=await create(sb,'PILOT-B','Hospital B Department');
    const changed=await send(app,sa,'/admin/departments/'+deptA.record.id+'/edit',{method:'POST',body:{
      ...deptA.payload,name:'Hospital A Department Updated',revision:deptA.record.revision,
    }});
    assert.equal(changed.statusCode,200,changed.body);
    const denied=await send(app,aa,'/admin/departments',{method:'POST',body:deptA.payload});
    assert.equal(denied.statusCode,403);
    const branch=await signIn(app,a,'branch.it');
    assert.equal(hasCode((await send(app,branch,'/admin/departments?q=PILOT-A')).json(),'PILOT-A'),false);

    for(const [mine,other,session,db] of [[deptA,deptB,sa,ca],[deptB,deptA,sb,cb]]){
      const result=(await send(app,session,'/admin/departments?q=PILOT')).json();
      assert.ok(hasCode(result,mine.payload.code));
      assert.ok(!hasCode(result,other.payload.code));
      const audit=(await send(app,session,'/admin/audit?source=his.departments')).json().items;
      assert.ok(audit.some(event=>event.after?.code===mine.payload.code && event.action==='INSERT'));
      assert.ok(!audit.some(event=>event.after?.code===other.payload.code));
      const event=await row(db,"SELECT db_principal,actor_id,after->>'code' AS code FROM his.z_departments WHERE after->>'code'=$1",
        [mine.payload.code]);
      assert.equal(event.db_principal,db===ca?a.principal:b.principal);
      assert.equal(event.actor_id,session.staff.id);
    }
    const restarted=await make(config);
    try {
      assert.ok(hasCode((await send(restarted,sa,'/admin/departments?q=PILOT')).json(),'PILOT-A'));
      assert.ok(!hasCode((await send(restarted,sa,'/admin/departments?q=PILOT')).json(),'PILOT-B'));
    } finally {await restarted.close();}
  });

  await t.test('wrong valid pool, disabled customer, removed membership and unreachable database fail closed',async()=>{
    const wrong=await make({...config,customers:[{...pa.route,connectionString:pb.route.connectionString},...config.customers.slice(1)]});
    const response=await send(wrong,sa,'/patients/'+sharedPatient);
    assert.equal(response.statusCode,503);
    assert.equal(response.json().code,'TENANT_DATABASE_MISMATCH');
    assert.doesNotMatch(response.body,/Hospital [AB]|Synthetic|postgresql/);
    await wrong.close();

    // Even when the database name and login match, the protected marker must match.
    const wrongMarker='a0000000-0000-4000-8000-000000000004';
    await ca.query('UPDATE public.lifehis_customer_identity SET customer_id=$1',[wrongMarker]);
    try {
      const mismatch=await send(app,sa,'/patients/'+sharedPatient);
      assert.equal(mismatch.statusCode,503);
      assert.equal(mismatch.json().code,'TENANT_DATABASE_MISMATCH');
    } finally { await ca.query('UPDATE public.lifehis_customer_identity SET customer_id=$1',[a.id]); }

    const disabled=await make({...config,customers:[{...pa.route,enabled:false},...config.customers.slice(1)]});
    assert.equal((await send(disabled,sa,'/me')).statusCode,401);
    await disabled.close();

    const { [alias('it.admin','a')]:removed,...remaining }=config.memberships;
    assert.equal(removed,a.id);
    const revoked=await make({...config,memberships:remaining});
    assert.equal((await send(revoked,sa,'/me')).statusCode,401);
    await revoked.close();

    const broken=await make({...config,customers:[{...pa.route,connectionString:'postgresql://127.0.0.1:1/unavailable'},...config.customers.slice(1)]});
    const unavailable=await send(broken,sa,'/me');
    assert.equal(unavailable.statusCode,503);
    assert.equal(unavailable.json().code,'TENANT_DATABASE_UNAVAILABLE');
    assert.equal((await send(broken,sb,'/me')).statusCode,200);
    await broken.close();
  });

  await t.test('pool cap, budget accounting, idle eviction and shutdown drain',async()=>{
    const pools=new TenantPools(new TenantAccess(config),{...config,maxPools:1,connectionsPerPool:1,idleMs:80});
    try {
      const scopedDb=new Database(pools);
      await assert.rejects(()=>scopedDb.query('SELECT 1'),{code:'SIGN_IN_REQUIRED'});
      assert.deepEqual(pools.stats(),{pools:0,total:0,idle:0,waiting:0});
      const hold=await pools.acquire(a.id);
      try {
        const pid=(await row(hold.client,'SELECT pg_backend_pid() AS pid')).pid;
        await assert.rejects(()=>pools.acquire(b.id),{code:'TENANT_DATABASE_UNAVAILABLE'});
        hold.release();
        const reused=await pools.acquire(a.id);
        try {assert.equal((await row(reused.client,'SELECT pg_backend_pid() AS pid')).pid,pid);}
        finally {reused.release();}
      } finally {hold.release();}
      assert.equal(pools.stats().pools,1);
      const replacement=await pools.acquire(b.id);
      try {
        assert.equal((await row(replacement.client,'SELECT current_database() AS name')).name,b.database);
        assert.equal(pools.stats().pools,1);
      } finally {replacement.release();}
      await idle(()=>pools.stats().pools===0);
      assert.deepEqual(pools.stats(),{pools:0,total:0,idle:0,waiting:0});
      const last=await pools.acquire(a.id);
      let closed=false;
      const drain=pools.close().then(()=>{closed=true;});
      try {
        await delay(25);
        assert.equal(closed,false);
        await assert.rejects(()=>pools.acquire(b.id),{code:'TENANT_DATABASE_UNAVAILABLE'});
      } finally {last.release();}
      await drain;
      assert.equal(pools.stats().total,0);
    } finally {await pools.close();}
  });

  await t.test('Chrome completes real Administration and OP workflows for both hospitals',async()=>{
    browser=await chromium.launch({executablePath:process.env.HIS_CHROME||'/usr/bin/google-chrome'});
    const url=await app.listen({host:'127.0.0.1',port:0});
    const errors=[];
    const button=(page,name)=>page.getByRole('button',{name,exact:true});
    const tile=(page,name)=>page.locator('[data-adm-tile="'+name+'"]');
    const signInPage=async(customer,kind,route)=>{
      const context=await browser.newContext({viewport:{width:1649,height:929}});
      const page=await context.newPage();
      page.setDefaultTimeout(10000);
      page.on('pageerror',error=>errors.push(error.message));
      await page.goto(url+'/#'+route);
      await page.getByLabel('Staff username or email').fill(alias(kind,customer.slug));
      await page.getByLabel('Password').fill(customer.staffPasswords[kind+'@lifehis.test']);
      const response=page.waitForResponse(r=>new URL(r.url()).pathname===pathPrefix+'/auth/sign-in');
      await button(page,'Sign in').click();
      assert.equal((await response).status(),200);
      return page;
    };
    const post=async(page,path,click,status)=>{
      const response=page.waitForResponse(r=>new URL(r.url()).pathname===pathPrefix+path && r.request().method()==='POST');
      await click();
      const completed=await response;
      assert.equal(completed.status(),status);
      return completed.json();
    };
    const tenants=[[a,b,ca,sa],[b,a,cb,sb]];
    const results=await Promise.all(tenants.map(async ([mine,other,db,admin])=>{
      const centerName=mine.hospitalName+' Browser Center';
      const centerCode='SC-SAAS';
      const floor='Level '+mine.slug.toUpperCase();
      const page=await signInPage(mine,'it.admin','admin');
      try {
        await page.locator('header').getByText(mine.hospitalName+' Report',{exact:true}).waitFor();
        await tile(page,'Department Master').click();
        await page.getByText(mine.hospitalName+' Department'+(mine===a?' Updated':''),{exact:true}).waitFor();
        assert.equal(await page.getByText(other.hospitalName+' Department',{exact:false}).count(),0);
        await button(page,'Back to Administration').click();
        await tile(page,'Service Center Master').click();
        await button(page,'Add service center').click();
        const dialog=page.getByRole('dialog');
        await dialog.getByLabel('Service center code *').fill(centerCode);
        await dialog.getByLabel('Service center name *').fill(centerName);
        await dialog.getByLabel('Service center area *',{exact:true}).selectOption('Radiology / Imaging');
        await dialog.getByLabel('Location').fill('Ground Floor');
        await button(page,'Create service center').click();
        const savedRow=page.getByRole('row').filter({hasText:centerName});
        await button(savedRow,'Edit').click();
        await dialog.getByLabel('Location').fill(floor);
        await button(page,'Save changes').click();
        await savedRow.getByText(floor,{exact:true}).waitFor();
        await page.reload();
        await savedRow.getByText(floor,{exact:true}).waitFor();
        assert.equal(await page.getByText(other.hospitalName+' Browser Center',{exact:true}).count(),0);
        await button(page,'Back to Administration').click();
        await tile(page,'Audit Log').click();
        await page.getByRole('textbox',{name:'Search user, module or event'}).fill('Location changed');
        await page.getByRole('row').filter({hasText:'Location Ground Floor → '+floor}).getByText('Location changed',{exact:true}).waitFor();
        const audit=(await send(app,admin,'/admin/audit?source=his.service_centers')).json().items;
        assert.ok(audit.some(e=>e.after?.name===centerName && e.after.location===floor && e.prior?.location==='Ground Floor'));
        assert.ok(audit.every(e=>e.after?.name!==other.hospitalName+' Browser Center'));
        assert.equal((await row(db,'SELECT name FROM his.service_centers WHERE facility_id=$1 AND code=$2',['MAIN',centerCode])).name,centerName);
        if(mine===a) {
          const otherTab=await page.context().newPage();
          otherTab.setDefaultTimeout(10000);
          await otherTab.goto(url+'/#op');
          const signedOut=otherTab.waitForResponse(r=>new URL(r.url()).pathname===pathPrefix+'/auth/sign-out');
          await button(otherTab,'Sign out').click();
          assert.equal((await signedOut).status(),204);
          await page.getByRole('heading',{name:'Sign in to Zoe HIS'}).waitFor();
          assert.equal(await page.getByText('Location Ground Floor → '+floor,{exact:false}).count(),0);
        }
      } finally {await page.context().close();}

      const reception=await signInPage(mine,'reception.one','op');
      try {
        await reception.getByLabel('Mobile number *',{exact:true}).fill('0000000093');
        await reception.getByLabel('First name *',{exact:true}).fill(mine.hospitalName);
        await reception.getByLabel('Last name',{exact:true}).fill('Registration');
        await reception.getByLabel('Age *',{exact:true}).fill('33');
        await reception.getByLabel('Department',{exact:true}).selectOption('D01');
        const registered=await post(reception,'/patients/registrations',()=>button(reception,'Register & generate token').click(),201);
        await button(reception,'Print token').click();
        const slip=reception.locator('#print-slip');
        await slip.getByText(mine.hospitalName+' Report',{exact:true}).waitFor();
        await slip.getByText(registered.token.code,{exact:true}).waitFor();
        assert.equal(await slip.getByText(other.hospitalName+' Report',{exact:true}).count(),0);
        const filename=join(lab.directory,mine.slug+'-walk-in-token.pdf');
        await reception.pdf({path:filename});
        const pdf=spawnSync('pdftotext',[filename,'-'],{encoding:'utf8'});
        assert.equal(pdf.status,0);
        assert.ok(pdf.stdout.includes(mine.hospitalName+' Report'));
        assert.ok(pdf.stdout.includes(mine.hospitalName+' Registration'));
        assert.ok(pdf.stdout.includes(registered.token.code));
        assert.ok(!pdf.stdout.includes(other.hospitalName));
        await button(reception,'Close').click();
        await button(reception,'View in token queue').click();
        await reception.getByRole('cell',{name:registered.token.code,exact:true}).waitFor();

        const search=reception.getByLabel('Search patient, UHID or mobile');
        await search.fill('LH-00-91000');
        await button(reception,'View patient').click();
        const patient=reception.getByRole('dialog');
        await patient.getByRole('heading',{name:mine.hospitalName+' Synthetic'}).waitFor();
        await button(patient,'Book appointment').click();
        await reception.getByLabel('Consultant',{exact:true}).selectOption('DR01');
        await button(reception,'09:00 · Available').click();
        const booked=await post(reception,'/op/appointments',()=>button(reception,'Book appointment').click(),201);
        assert.equal(booked.appointment.patientId,sharedPatient);

        const appointment=reception.getByRole('row').filter({hasText:mine.hospitalName+' Synthetic'});
        const checkPath='/op/appointments/'+booked.appointment.id+'/check-in';
        const arrived=await post(reception,checkPath,()=>button(appointment,'Check-in & issue token').click(),200);
        assert.equal(arrived.replayed,false);
        const repeat=await post(reception,checkPath,()=>button(appointment,'View check-in').click(),200);
        assert.equal(repeat.replayed,true);
        assert.equal(repeat.tokenId,arrived.tokenId);
        await button(reception,'View in token queue').click();
        const queued=reception.getByRole('row').filter({hasText:arrived.code});
        await queued.getByText('Waiting',{exact:true}).waitFor();
        await post(reception,'/op/queue/actions',()=>button(queued,'Call').click(),200);
        await post(reception,'/op/queue/actions',()=>button(queued,'Done').click(),200);
        await queued.getByText('Done',{exact:true}).waitFor();
        await reception.reload();
        await button(reception,'Token Queue').click();
        await queued.getByText('Done',{exact:true}).waitFor();
        assert.equal(await reception.getByText(other.hospitalName+' Synthetic',{exact:true}).count(),0);
        await search.fill('Ravi');
        await button(reception,'View patient').click();
        await button(patient,'Book appointment').click();
        await reception.getByLabel('Consultant',{exact:true}).selectOption('DR01');
        await button(reception,'09:30 · Available').click();
        const toCancel=await post(reception,'/op/appointments',()=>button(reception,'Book appointment').click(),201);
        reception.once('dialog',dialog=>dialog.accept());
        const cancelled=await post(reception,'/op/appointments/'+toCancel.appointment.id+'/cancel',
          ()=>button(reception.getByRole('row').filter({hasText:'Ravi Fixture'}),'Cancel appointment').click(),200);
        assert.equal(cancelled.status,'Cancelled');
        await button(reception,'09:30 · Available').waitFor();
        const local=await row(db,`SELECT a.status, q.status AS queue_status, e.id AS encounter, v.id AS visit
          FROM his.appointments a JOIN his.encounters e ON e.appointment_id=a.id
          JOIN his.op_visits v ON v.encounter_id=e.id JOIN his.op_tokens q ON q.visit_id=v.id WHERE q.id=$1`,[arrived.tokenId]);
        assert.deepEqual(local,{status:'Checked-in',queue_status:'Done',encounter:arrived.encounterId,visit:arrived.visitId});
        return {registered,booked,arrived};
      } finally {await reception.context().close();}
    }));
    assert.equal(results[0].booked.appointment.time,results[1].booked.appointment.time);
    for(const [idx,[mine]] of tenants.entries()) {
      const privateOther=results[1-idx];
      const receptionist=await signIn(app,mine,'reception.one');
      assert.equal((await send(app,receptionist,'/patients/'+privateOther.registered.patient.id)).statusCode,404);
      assert.equal((await send(app,receptionist,'/op/appointments/'+privateOther.booked.appointment.id+'/check-in',{method:'POST'})).statusCode,404);
      const foreignToken=await send(app,receptionist,'/op/queue/actions',{method:'POST',body:{
        consultantId:'DR01',tokenId:privateOther.arrived.tokenId,revision:0,action:'Call',
      }});
      assert.equal(foreignToken.statusCode,404);
      const queue=(await send(app,receptionist,'/op/queue')).json().items;
      assert.ok(queue.some(token=>token.id===results[idx].arrived.tokenId && token.status==='Done'));
      assert.ok(queue.every(token=>token.id!==privateOther.arrived.tokenId));
    }
    assert.deepEqual(errors,[]);
    t.diagnostic('Two concurrent Chrome staff contexts booked the same slot time in separate hospitals, verified 011 audit details, and printed the actual OP token slip for each.');
  });

  await t.test('migrations 022 and 023 upgrade two populated 021 databases without rewriting services or tariffs',async()=>{
    const folder=await mkdtemp(join(lab.directory,'version-021-'));
    const directory=pathToFileURL(folder+'/');
    await cp(new URL('../db/migrations/',import.meta.url),directory,{recursive:true});
    await unlink(join(folder,'022_service_identities.sql'));
    await unlink(join(folder,'023_tariff_group_comparison.sql'));
    for(const [index,customer] of [a,b].entries()) {
      const name='pilot_upgrade_'+customer.slug;
      await lab.admin.query('CREATE DATABASE '+name+' TEMPLATE template0');
      const db=await lab.connect(name);
      try {
        await migrate(db,undefined,{directory});
        await seed(db,customer.staffPasswords,true);
        await db.query(`INSERT INTO his.facility_tariff_groups (facility_id,tariff_group_id)
          SELECT facility_id,id FROM his.tariff_groups WHERE facility_id='MAIN' AND code='GENERAL'`);
        await db.query(`INSERT INTO his.service_tariff_revisions (facility_id,service_id,tariff_group_id,effective_from,amount_minor,active)
          SELECT 'MAIN','S001',tariff_group_id,'2026-01-01',$1,true FROM his.facility_tariff_groups WHERE facility_id='MAIN'`,[index]);
        const snapshot=async()=>row(db,`SELECT
          (SELECT jsonb_agg(to_jsonb(s)-'logical_service_id' ORDER BY facility_id,id) FROM his.services s) AS services,
          (SELECT jsonb_agg(to_jsonb(r) ORDER BY facility_id,id) FROM his.service_tariff_revisions r) AS tariffs`);
        const before=await snapshot();
        await migrate(db);
        await migrate(db);
        assert.deepEqual(await snapshot(),before);
        assert.equal((await row(db,'SELECT count(*)::int AS n FROM his.services WHERE logical_service_id IS NOT NULL')).n,0);
      } finally {await db.end();}
    }
  });

  await t.test('service identity links, facility permissions, rollback and concurrency',async()=>{
    const serviceApp=await make(config);
    const path='/admin/services';
    const aAdmin=await signIn(serviceApp,a);
    const aSecond=await signIn(serviceApp,a);
    const bAdmin=await signIn(serviceApp,b);
    const branchAdmin=await signIn(serviceApp,a,'branch.it');
    const get=(session,suffix)=>send(serviceApp,session,path+suffix);
    const post=(session,suffix,body)=>send(serviceApp,session,path+suffix,{method:'POST',body});
    const check=(result,status)=>{assert.equal(result.statusCode,status,result.body);return result.json();};
    const fixture={name:'Synthetic linked service',classification:'lab'};
    const links=[{facilityId:'BRANCH',serviceId:'LINK-BRANCH',revision:0},
      {facilityId:'MAIN',serviceId:'LINK-MAIN',revision:0}];
    await ca.query(`INSERT INTO his.services(facility_id,id,code,name,classification,standard_minor)
      VALUES ('BRANCH','LINK-BRANCH','LINK-BRANCH',$1,'lab',1200),('MAIN','LINK-MAIN','LINK-MAIN',$1,'lab',3400)`,[fixture.name]);
    const before=(await ca.query("SELECT facility_id,id,code,standard_minor FROM his.services ORDER BY facility_id,id")).rows;
    check(await get(aAdmin,'?facilityId=BRANCH'),403);
    check(await post(aAdmin,'/identities',{...fixture,links}),403);
    await ca.query(`INSERT INTO his.service_facility_grants(identity_id,facility_id,can_edit)
      SELECT id,target,editable FROM his.staff_identities CROSS JOIN (VALUES ('MAIN',true),('BRANCH',false)) g(target,editable)
      WHERE employee_id='IT01' AND facility_id='MAIN'`);
    check(await get(aAdmin,'?facilityId=BRANCH'),200);
    check(await get(aAdmin,'/LINK-BRANCH/tariffs/matrix?facilityId=BRANCH'),200);
    check(await post(aAdmin,'/LINK-BRANCH/status?facilityId=BRANCH',{active:false,revision:0}),403);
    check(await post(aAdmin,'/identities',{...fixture,links}),403);
    await ca.query("INSERT INTO his.role_permissions(role_id,permission) VALUES('it-admin','admin.services.shared-write')");
    check(await post(aAdmin,'/identities',{...fixture,links}),403);
    await ca.query("UPDATE his.service_facility_grants SET can_edit=true WHERE facility_id='BRANCH'");
    check(await post(aAdmin,'/identities',{...fixture,links:[links[0],{...links[0],serviceId:'OTHER'}]}),409);
    check(await post(aAdmin,'/identities',{...fixture,links:[links[0],{...links[1],serviceId:'MISSING'}]}),409);
    assert.equal((await row(ca,'SELECT count(*)::int AS n FROM his.service_identities')).n,0);
    assert.equal((await row(ca,"SELECT revision FROM his.services WHERE facility_id='BRANCH' AND id='LINK-BRANCH'")).revision,0);

    const linked=check(await post(aAdmin,'/identities',{...fixture,links}),201);
    const detail='/identities/'+linked.id;
    assert.equal(check(await get(aAdmin,detail),200).links.length,2);
    await cb.query(`INSERT INTO his.service_facility_grants(identity_id,facility_id,can_edit)
      SELECT id,'MAIN',true FROM his.staff_identities WHERE employee_id='IT01' AND facility_id='MAIN'`);
    check(await get(bAdmin,'?facilityId=MAIN'),200);
    check(await get(bAdmin,detail),404);
    check(await get(branchAdmin,detail),404);
    check(await post(aAdmin,detail+'/edit',{...fixture,revision:0,links:[links[0]]}),409);
    await assert.rejects(()=>ca.query("UPDATE his.services SET name='Wrong' WHERE logical_service_id=$1",[linked.id]),{code:'23503'});
    await assert.rejects(()=>ca.query(`INSERT INTO his.services(facility_id,id,code,name,classification,standard_minor,logical_service_id)
      VALUES('BRANCH','DUP','DUP',$1,'lab',0,$2)`,[fixture.name,linked.id]),{code:'23505'});
    await ca.query("UPDATE his.service_facility_grants SET can_edit=false WHERE facility_id='BRANCH'");
    check(await post(aAdmin,detail+'/edit',{...fixture,name:'Blocked',revision:0}),403);
    await ca.query("UPDATE his.service_facility_grants SET can_edit=true WHERE facility_id='BRANCH'");

    const concurrent=await Promise.all([aAdmin,aSecond].map((session,index)=>
      post(session,detail+'/edit',{...fixture,name:'Revised service '+index,classification:'radiology',revision:0})));
    assert.deepEqual(concurrent.map(result=>result.statusCode).sort(),[200,409]);
    const after=check(await get(aAdmin,detail),200);
    assert.equal(after.revision,1);
    assert.ok(after.links.every(item=>item.revision===2));
    const records=(await ca.query('SELECT name,classification FROM his.services WHERE logical_service_id=$1',[linked.id])).rows;
    assert.deepEqual(records,Array.from({length:2},()=>({name:after.name,classification:'radiology'})));
    assert.deepEqual((await ca.query("SELECT facility_id,id,code,standard_minor FROM his.services ORDER BY facility_id,id")).rows,before);
    assert.equal((await row(cb,'SELECT count(*)::int AS n FROM his.service_identities')).n,0);
    const actorId=(await row(ca,"SELECT id FROM his.staff_identities WHERE facility_id='MAIN' AND employee_id='IT01'")).id;
    const audit=(await ca.query(`SELECT facility_id,actor_id FROM his.z_services
      WHERE after->>'logical_service_id'=$1 AND after->>'name'=$2 ORDER BY facility_id`,[linked.id,after.name])).rows;
    assert.deepEqual(audit,[{facility_id:'BRANCH',actor_id:actorId},{facility_id:'MAIN',actor_id:actorId}]);
    const sharedAudit=await row(ca,"SELECT actor_id,occurred_at FROM his.z_service_identities WHERE after->>'id'=$1 AND operation='UPDATE'",[linked.id]);
    assert.equal(sharedAudit.actor_id,actorId);
    assert.ok(sharedAudit.occurred_at);
    const opts=check(await get(aAdmin,'/options'),200);
    const dept=opts.departments.find(item=>item.active&&item.centerId);
    const localEdit={name:after.name,classification:after.classification,revision:2,code:'LINK-MAIN',
      departmentId:dept.id,centerId:dept.centerId,groupId:null,standardMinor:3400,
      insuranceMinor:null,gstPercent:0,active:true,sortOrder:27};
    const localPath='/LINK-MAIN/edit';
    assert.equal(check(await post(aAdmin,localPath,{...localEdit,name:'Blocked local rename'}),409).code,'SHARED_SERVICE_FIELDS');
    check(await post(aAdmin,localPath,localEdit),200);
    assert.deepEqual((await ca.query(`SELECT facility_id,sort_order FROM his.services
      WHERE logical_service_id=$1 ORDER BY facility_id`,[linked.id])).rows,
    [{facility_id:'BRANCH',sort_order:null},{facility_id:'MAIN',sort_order:27}]);

  });

  await t.test('atomic workspace creates branches and rejects stale, unauthorized and partially invalid saves',async()=>{
    const serviceApp=await make(config);
    const [admin,other]=await Promise.all([signIn(serviceApp,a),signIn(serviceApp,b)]);
    const route='/admin/services';
    const get=(session,path)=>send(serviceApp,session,route+path);
    const write=(session,body)=>send(serviceApp,session,route+'/workspace',{method:'POST',body});
    const configuration=async facilityId=>{
      const result=await get(admin,'/options?facilityId='+facilityId);
      assert.equal(result.statusCode,200);
      const {departments,centers}=result.json();
      return {code:'REVIEW-ATOMIC',departmentId:departments.find(d=>d.active).id,
        centerId:centers.find(c=>c.active).id,groupId:null,standardMinor:1500,insuranceMinor:null,gstPercent:0,active:true};
    };
    const [branch,main]=await Promise.all(['BRANCH','MAIN'].map(async facilityId=>({facilityId,configuration:await configuration(facilityId)})));
    const body={name:'Synthetic workspace service',classification:'general',branches:[main,branch]};
    assert.equal((await write(other,body)).statusCode,403);
    const invalid={...body,branches:[branch,{...main,configuration:{...main.configuration,centerId:branch.configuration.centerId}}]};
    assert.equal((await write(admin,invalid)).statusCode,409);
    assert.equal((await row(ca,"SELECT count(*)::int AS n FROM his.services WHERE code='REVIEW-ATOMIC'")).n,0);
    assert.equal((await row(ca,"SELECT count(*)::int AS n FROM his.service_identities WHERE name=$1",[body.name])).n,0);
    const created=await write(admin,body);
    assert.equal(created.statusCode,200,created.body);
    const saved=created.json();
    assert.equal(saved.branches.length,2);
    const edit={...body,logicalId:saved.logicalId,revision:0,branches:saved.branches.map(item=>({...item,
      configuration:{...body.branches.find(b=>b.facilityId===item.facilityId).configuration,standardMinor:2700}}))};
    const race=await Promise.all([write(admin,edit),write(admin,edit)]);
    assert.deepEqual(race.map(result=>result.statusCode).sort(),[200,409]);
    assert.equal((await row(ca,"SELECT count(*)::int AS n FROM his.services WHERE code='REVIEW-ATOMIC' AND standard_minor=2700")).n,2);
    assert.equal((await row(cb,"SELECT count(*)::int AS n FROM his.services WHERE code='REVIEW-ATOMIC'")).n,0);
    const path='/tariff-comparison?logicalId='+saved.logicalId;
    assert.equal((await get(other,path)).statusCode,404);
    assert.equal((await get(other,'/tariff-comparison?facilities=BRANCH')).statusCode,403);
    await ca.query(`INSERT INTO his.facility_tariff_groups(facility_id,tariff_group_id,active)
      SELECT facility_id,id,true FROM his.tariff_groups WHERE code IN ('GENERAL','DELUXE')
      ON CONFLICT(facility_id,tariff_group_id) DO UPDATE SET active=true`);
    const {id:comparisonId}=await row(ca,"INSERT INTO his.tariff_group_comparisons(name) VALUES ('Shared general') RETURNING id");
    await ca.query("UPDATE his.tariff_groups SET comparison_id=$1 WHERE code='GENERAL'",[comparisonId]);
    await assert.rejects(()=>ca.query("UPDATE his.tariff_groups SET comparison_id=$1 WHERE facility_id='MAIN' AND code='DELUXE'",[comparisonId]),{code:'23505'});
    await ca.query(`INSERT INTO his.service_tariff_revisions(facility_id,service_id,tariff_group_id,effective_from,amount_minor,active)
      SELECT f.id,s.id,g.id,(statement_timestamp() AT TIME ZONE f.time_zone)::date+v.offset_days,v.amount,v.active
      FROM his.services s JOIN his.facilities f ON f.id=s.facility_id
      JOIN his.tariff_groups g ON g.facility_id=f.id AND g.code='GENERAL'
      JOIN (VALUES ('MAIN',0,0,true),('MAIN',1,1250,true),('BRANCH',0,NULL,false)) v(facility,offset_days,amount,active)
        ON v.facility=f.id WHERE s.logical_service_id=$1`,[saved.logicalId]);
    const result=await get(admin,path);
    assert.equal(result.statusCode,200,result.body);
    const facilities=result.json().items;
    assert.equal(facilities.length,2);
    const mainRates=facilities.find(f=>f.facilityId==='MAIN').groups;
    const branchRates=facilities.find(f=>f.facilityId==='BRANCH').groups;
    assert.equal(mainRates.find(g=>g.code==='GENERAL').comparisonId,comparisonId);
    assert.equal(mainRates.find(g=>g.code==='GENERAL').current.amountMinor,0);
    assert.equal(mainRates.find(g=>g.code==='GENERAL').next.amountMinor,1250);
    assert.equal(branchRates.find(g=>g.code==='GENERAL').current.active,false);
    assert.ok([mainRates,branchRates].every(rates=>rates.find(g=>g.code==='DELUXE').comparisonId===null));
    const reader=await signIn(serviceApp,a,'branch.it');
    assert.equal((await get(reader,path+'&facilities=MAIN')).statusCode,403);
    assert.deepEqual((await get(reader,path)).json().items.map(f=>f.facilityId),['BRANCH']);
    assert.equal((await get(reader,'/tariff-groups?facilityId=MAIN')).statusCode,403);

  });

  await t.test('logical backup and separate Hospital A restore leave Hospital B unchanged',{skip:!process.env.HIS_PG_BIN},async()=>{
    const toolDir=resolve(process.env.HIS_PG_BIN);
    await Promise.all(['pg_dump','pg_restore'].map(tool=>access(join(toolDir,tool))));
    const dest='pilot_restore_a';
    const snapshot=async db=>{
      const names=(await db.query("SELECT tablename FROM pg_tables WHERE schemaname='his' AND starts_with(tablename,'z_') ORDER BY tablename")).rows;
      const history={};
      const business={};
      for(const {tablename} of names) {
        assert.match(tablename,/^z_[a-z_]+$/);
        history[tablename]=await row(db,`SELECT count(*)::int AS count,
          md5(coalesce(string_agg(to_jsonb(h)::text,E'\\n' ORDER BY event_id),'')) AS hash FROM his.${tablename} h`);
      }
      for(const name of ['departments','patients','appointments','op_visits','op_tokens','encounters','hospital_settings','account_groups','account_types','ledgers','administration_groups','services','service_identities','service_facility_grants','tariff_groups','tariff_group_comparisons']) {
        business[name]=await row(db,`SELECT count(*)::int AS count,
          md5(coalesce(string_agg(to_jsonb(r)::text,E'\\n' ORDER BY to_jsonb(r)::text),'')) AS hash FROM his.${name} r`);
      }
      return { history,
        business,
        identity:await row(db,'SELECT customer_id,ready FROM public.lifehis_customer_identity WHERE singleton'),
        migrations:(await db.query('SELECT filename,checksum FROM public.his_migrations ORDER BY filename')).rows,
      };
    };
    const [beforeA,beforeB]=await Promise.all([snapshot(ca),snapshot(cb)]);
    const archive=join(lab.directory,'hospital-a.dump');
    const runTool=(name,args)=>{
      const result=spawnSync(join(toolDir,name),args,{env:lab.backupEnv(),encoding:'utf8'});
      assert.equal(result.status,0,'Disposable '+name+' failed: '+(result.error?.message??result.stderr));
    };
    await lab.verify();
    runTool('pg_dump',['--no-password','--format=custom','--file='+archive,'--dbname='+a.database]);
    await lab.admin.query('CREATE DATABASE '+dest+' TEMPLATE template0 ALLOW_CONNECTIONS false');
    await lab.admin.query('REVOKE ALL ON DATABASE '+dest+' FROM PUBLIC; ALTER DATABASE '+dest+' ALLOW_CONNECTIONS true');
    runTool('pg_restore',['--no-password','--single-transaction','--exit-on-error','--dbname='+dest,archive]);
    const restored=await lab.connect(dest);
    assert.deepEqual(await snapshot(restored),beforeA);
    assert.deepEqual(await snapshot(cb),beforeB);
    for(const c of [a,b]){
      await assert.rejects(()=>lab.connect(dest,{user:c.principal,password:c.secret}),{code:'42501'});
    }
    t.diagnostic('Restore matched '+Object.keys(beforeA.history).length+' history tables, '+Object.keys(beforeA.business).length+
      ' business tables, marker and '+beforeA.migrations.length+' migration checksums. Archive '+(await stat(archive)).size+' bytes.');
  });

  await t.test('a managed migration as Hospital A owner audits the first write in A only',async()=>{
    const folder=await mkdtemp(join(lab.directory,'managed-'));
    const directory=pathToFileURL(folder+'/');
    await cp(new URL('../db/migrations/',import.meta.url),directory,{recursive:true});
    await writeFile(join(folder,'z_test_synthetic_handoff.sql'),`
      CREATE TABLE his.synthetic_handoff(id integer PRIMARY KEY, label text NOT NULL);
      INSERT INTO his.synthetic_handoff VALUES(1,'Ready');
      UPDATE his.synthetic_handoff SET label='Complete' WHERE id=1;`);
    const owner=await lab.connect(a.database);
    try {
      await owner.query('SET ROLE pilot_hospital_a_owner');
      await migrate(owner,undefined,{directory});
      await migrate(owner,undefined,{directory});
      const {rows}=await owner.query(`SELECT operation,prior->>'label' AS prior,after->>'label' AS after
        FROM his.z_synthetic_handoff ORDER BY event_id`);
      assert.deepEqual(rows,[{operation:'INSERT',prior:null,after:'Ready'},{operation:'UPDATE',prior:'Ready',after:'Complete'}]);
      assert.equal((await row(owner,'SELECT created_at IS NOT NULL AND updated_at IS NOT NULL AS stamped FROM his.synthetic_handoff')).stamped,true);
      assert.equal((await row(cb,"SELECT to_regclass('his.synthetic_handoff') AS name")).name,null);
      assert.equal((await row(cb,'SELECT count(*)::int AS migrations FROM public.his_migrations')).migrations,23);
    } finally {await owner.end();}
  });
});
