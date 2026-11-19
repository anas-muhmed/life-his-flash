import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { access,stat } from 'node:fs/promises';
import { join,resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import test from 'node:test';
import { chromium } from 'playwright';
import { makeApp } from '../dist/server/app.js';
import { Database } from '../dist/server/db.js';
import { TenantAccess } from '../dist/server/tenancy/access.js';
import { TenantPools } from '../dist/server/tenancy/pools.js';
import { fixture,startLab } from '../scripts/saas-pilot/lab.mjs';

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

test('synthetic two-hospital pilot reuses LIFE HIS with verified database routing', {timeout:120000}, async t=>{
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
      assert.deepEqual(result.versions,{migrationCount:9,latest:'009_admin_configuration.sql',auditedTables:24});
    }
    assert.equal((await lab.provision(a)).action,'verified-existing');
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

  await t.test('equal patient IDs, concurrent production routes and facility-scoped Administration',async()=>{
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
    assert.equal((await send(app,aa,'/pilot/report/'+'e0000000-0000-4000-8000-000000000999')).statusCode,404);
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
    const response=await send(wrong,sa,'/pilot/report/'+sharedPatient);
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

  await t.test('Chrome uses the shared Administration page and prints customer-bound PDF',async()=>{
    browser=await chromium.launch({executablePath:process.env.HIS_CHROME||'/usr/bin/google-chrome'});
    const url=await app.listen({host:'127.0.0.1',port:0});
    for(const [mine,other] of [[a,b],[b,a]]) {
      const page=await browser.newPage({viewport:{width:1649,height:929}});
      try {
        await page.goto(url+'/#admin');
        await page.getByLabel('Staff email').fill(alias('it.admin',mine.slug));
        await page.getByLabel('Password').fill(mine.staffPasswords['it.admin@lifehis.test']);
        await page.getByRole('button',{name:'Sign in',exact:true}).click();
        await page.locator('[data-adm-tile="Department Master"]').click();
        await page.getByText(mine.hospitalName+' Department'+(mine===a?' Updated':''),{exact:true}).waitFor();
        assert.equal(await page.getByText(other.hospitalName+' Department',{exact:false}).count(),0);
        await page.reload();
        await page.getByText(mine.hospitalName+' Department'+(mine===a?' Updated':''),{exact:true}).waitFor();

        // Separate patient-reader login through the same real server, with no branding cache.
        const reader=await signIn(app,mine,'reception.one');
        const response=await send(app,reader,'/pilot/report/'+sharedPatient);
        assert.equal(response.statusCode,200,response.body);
        const report=response.json();
        assert.equal(report.tenantId,mine.id);
        assert.equal(report.facilityId,'MAIN');
        assert.equal(report.patient.id,sharedPatient);
        assert.equal(report.hospitalName,mine.hospitalName+' Report');
        assert.equal(report.patient.name,mine.hospitalName+' Synthetic');
        const filename=join(lab.directory,report.tenantId+'-'+report.patient.id+'.pdf');
        await page.setContent('<h1></h1><p></p><small></small>');
        await page.evaluate(data=>{
          document.querySelector('h1').textContent=data.hospitalName;
          document.querySelector('p').textContent=data.patient.name;
          document.querySelector('small').textContent=data.tenantId;
        },report);
        await page.pdf({path:filename});
        const extracted=spawnSync('pdftotext',[filename,'-'],{encoding:'utf8'});
        assert.equal(extracted.status,0);
        assert.ok(extracted.stdout.includes(mine.hospitalName+' Report'));
        assert.ok(extracted.stdout.includes(mine.hospitalName+' Synthetic'));
        assert.ok(extracted.stdout.includes(mine.id));
        assert.ok(!extracted.stdout.includes(other.hospitalName));
      } finally { await page.close(); }
    }
  });

  await t.test('logical backup and separate Hospital A restore leave Hospital B unchanged',{skip:!process.env.HIS_PG_BIN},async()=>{
    const toolDir=resolve(process.env.HIS_PG_BIN);
    await Promise.all(['pg_dump','pg_restore'].map(tool=>access(join(toolDir,tool))));
    const dest='pilot_restore_a';
    const snapshot=async db=>{
      const names=(await db.query("SELECT tablename FROM pg_tables WHERE schemaname='his' AND starts_with(tablename,'z_') ORDER BY tablename")).rows;
      const history={};
      for(const {tablename} of names) {
        assert.match(tablename,/^z_[a-z_]+$/);
        history[tablename]=await row(db,`SELECT count(*)::int AS count,
          md5(coalesce(string_agg(to_jsonb(h)::text,E'\\n' ORDER BY event_id),'')) AS hash FROM his.${tablename} h`);
      }
      return { history,
        departments:await row(db,`SELECT count(*)::int AS n,md5(string_agg(to_jsonb(d)::text,E'\\n' ORDER BY id,facility_id)) AS hash
          FROM his.departments d`),
        patient:await row(db,'SELECT id,display_name FROM his.patients WHERE id=$1',[sharedPatient]),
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
    t.diagnostic('Restore matched '+Object.keys(beforeA.history).length+' history tables, department hash, patient, marker and 9 migrations. Archive '+(await stat(archive)).size+' bytes.');
  });
});
