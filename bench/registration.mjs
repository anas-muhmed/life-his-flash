import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { cpus, totalmem, release, platform, arch } from 'node:os';
import { performance } from 'node:perf_hooks';
import { mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { setTimeout as pause } from 'node:timers/promises';
import { resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import pg from 'pg';
import { startLocal } from '../scripts/local-runtime.mjs';
import { patientSearchSql } from '../dist/server/repositories/reads.js';

const integer = (name,fallback) => {
  const n=Number(process.env[name] ?? fallback);
  if (!Number.isSafeInteger(n) || n<1) throw Error(name+' needs a positive integer');
  return n;
};
const warmupSeconds=integer('HIS_BENCH_WARMUP',4);
const durationSeconds=integer('HIS_BENCH_DURATION',12);
const periodMs=integer('HIS_BENCH_PERIOD_MS',500);
const repetitions=integer('HIS_BENCH_REPS',3);
const writeVus=integer('HIS_BENCH_WRITE_VUS',10);
const readLevels=(process.env.HIS_BENCH_VUS ?? '1,10,50').split(',').map(x=>Number(x));
if (readLevels.some(n=>!Number.isInteger(n)||n<1||n>100)) throw Error('Read VUs must be integers from 1 to 100.');
const out=resolve(process.env.HIS_BENCH_OUT ?? '../work/lifehis-slice1/benchmark');
await mkdir(out,{recursive:true});

const run=await startLocal({timing:true});
const runtime=new pg.Client({connectionString:run.runtime});
await runtime.connect();
const {admin}=run;
const percent=(values,p)=>{
  const sorted=values.slice().sort((a,b)=>a-b);
  return Number(sorted[Math.max(0,Math.ceil(sorted.length*p)-1)].toFixed(3));
};
const metrics=values=>({p50:percent(values,.5),p95:percent(values,.95),p99:percent(values,.99),max:Math.max(...values)});
const sha=content=>createHash('sha256').update(content).digest('hex');
const postmasterPid=Number((await readFile(resolve(run.dataDir,'postmaster.pid'),'utf8')).split('\n')[0]);
const clockTicks=Number(execFileSync('getconf',['CLK_TCK'],{encoding:'utf8'}));
const pageSize=Number(execFileSync('getconf',['PAGESIZE'],{encoding:'utf8'}));

async function sourceManifest() {
  const files=['package.json','package-lock.json','tsconfig.json','vite.config.mjs'];
  for (const dir of ['server','web','db','scripts','bench','tests']) {
    for (const file of await readdir(dir,{recursive:true})) {
      if (file.startsWith('dist/') || file === 'dist') continue;
      const path=dir+'/'+file;
      if ((await stat(path)).isFile()) files.push(path);
    }
  }
  const hash=async path=>sha(await readFile(path))+'  '+path;
  return (await Promise.all(files.sort().map(hash))).join('\n')+'\n';
}

async function seedRange(start,end) {
  await admin.query(`INSERT INTO his.patients(facility_id,uhid,first_name,last_name,mobile,age_years,age_as_of,sex,category)
    SELECT CASE WHEN i%5=0 THEN 'BRANCH' ELSE 'MAIN' END,
      'LH-00-' || lpad(i::text,7,'0'),
      CASE WHEN i%40=0 OR i%40=1 THEN 'Anjali' WHEN i%97=3 THEN 'Vivek' ELSE 'Synthetic' END,
      'Load ' || lpad(i::text,7,'0'),
      lpad((1000000+i/4)::text,10,'0'),18+i%71,'2026-01-01',
      CASE WHEN i%2=0 THEN 'Female' ELSE 'Male' END,'General'
    FROM generate_series($1::int,$2::int) AS i`,[start,end]);
  await admin.query('ANALYZE his.patients');
}

async function counts() {
  return Object.fromEntries((await admin.query('SELECT facility_id, count(*)::int AS count FROM his.patients GROUP BY facility_id')).rows.map(r=>[r.facility_id,r.count]));
}

const plans=[];
const searches=[
  {kind:'uhid',term:'LH-00-0000001'},
  {kind:'mobile',term:'0001000000'},
  {kind:'name',term:'Anjali'},
  {kind:'name',term:'Vivek Load 0000'},
];

async function capturePlans(total) {
  for (const search of searches) {
    const query=patientSearchSql(search.kind);
    const result=await runtime.query('EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) '+query,['MAIN',search.term]);
    plans.push({generatedRows:total,rowsByFacility:await counts(),...search,query,explain:result.rows[0]['QUERY PLAN']});
  }
}

async function fixtureSessions(number) {
  const tokens=Array.from({length:number},()=>randomBytes(32).toString('base64url'));
  await admin.query(`INSERT INTO his.staff_sessions(token_hash, identity_id, expires_at)
    SELECT hash, i.id, now() + interval '30 minutes'
    FROM unnest($1::text[]) WITH ORDINALITY AS hashes(hash, number)
    JOIN his.staff_identities i ON i.facility_id='MAIN' AND i.employee_id=CASE WHEN number%2=0 THEN 'REC01' ELSE 'REC02' END`,[tokens.map(sha)]);
  return tokens.map(t=>'lifehis_staff='+t);
}

async function procSnapshot() {
  const children=await readFile('/proc/'+postmasterPid+'/task/'+postmasterPid+'/children','utf8');
  const pids=[postmasterPid,...children.trim().split(/\s+/).filter(Boolean).map(Number)];
  const rows=await Promise.all(pids.map(async(pid)=>{
    const raw=await readFile('/proc/'+pid+'/stat','utf8').catch(()=>null);
    if (!raw) return null;
    const columns=raw.slice(raw.lastIndexOf(')')+2).split(' ');
    return {pid,ticks:Number(columns[11])+Number(columns[12]),rss:Number(columns[21])*pageSize};
  }));
  return rows.filter(Boolean);
}

const paths={read:'/api/v1/patients/search',write:'/api/v1/patients/registrations'};
const form={
  firstName:'Load',lastName:'Synthetic',mobile:'0000001234',age:42,sex:'Other',address:'',
  category:'General',departmentId:'D02',consultantId:'DR01',visitMode:'Walk-in',
};
let requestedWrites=0;
async function stage(kind,cookies,seconds,collect) {
  const started=performance.now();
  const deadline=started+seconds*1000;
  const samples=[];
  const errors=[];
  await Promise.all(cookies.map(async(cookie,worker)=>{
    let next=started+worker*periodMs/cookies.length;
    let i=worker;
    while (next<deadline) {
      const delay=next-performance.now();
      if (delay>0) await pause(delay);
      if (performance.now()>deadline) break;
      const body=kind==='read' ? {term:searches[i%searches.length].term}
        : {...form,lastName:'Synthetic '+ (++requestedWrites)};
      const json=JSON.stringify(body);
      const before=performance.now();
      try {
        const response=await fetch(run.url+paths[kind],{
          method:'POST',headers:{
            cookie,'content-type':'application/json',...(kind==='write' ? {'idempotency-key':randomUUID()} : {}),
          },body:json,signal:AbortSignal.timeout(8000),
        });
        const bytes=await response.arrayBuffer();
        const time=performance.now()-before;
        if (response.status!==(kind==='read'?200:201)) errors.push(response.status);
        else {
          const row=JSON.parse(Buffer.from(bytes).toString('utf8'));
          if (kind==='read' && (!Array.isArray(row.items) || !row.items.length)) errors.push('missing expected match');
          if (kind==='write' && (!row.token?.id || !row.patient?.id)) errors.push('missing expected registration');
        }
        if (collect) {
          const header=response.headers.get('server-timing') || '';
          const calls=Number(/queries;desc="(\d+)"/.exec(header)?.[1] ?? -1);
          const db=Number(/(?:^|, )db;dur=([\d.]+)/.exec(header)?.[1] ?? -1);
          const dbMax=Number(/dbmax;dur=([\d.]+)/.exec(header)?.[1] ?? -1);
          const acquire=Number(/acquire;dur=([\d.]+)/.exec(header)?.[1] ?? -1);
          samples.push({time,calls,db,dbMax,acquire,responseBytes:bytes.byteLength,requestBytes:Buffer.byteLength(json)});
        }
      } catch(error) {
        errors.push(error.name);
      }
      i++;
      next+=periodMs;
      if (next<performance.now()) next=performance.now();
    }
  }));
  return { samples,errors,elapsed:(performance.now()-started)/1000 };
}

async function repeat(kind,vus) {
  const cookies=await fixtureSessions(vus);
  const warm=await stage(kind,cookies,warmupSeconds,false);
  if (warm.errors.length) throw Error('Warm-up failures: '+JSON.stringify(warm.errors));
  const before=await procSnapshot();
  const firstCpu=process.cpuUsage();
  let peakNode=process.memoryUsage.rss();
  let peakPg=before.reduce((a,b)=>a+b.rss,0);
  const poolSnapshots=[];
  let sampling;
  const monitor=setInterval(()=>{
    if (sampling) return;
    sampling=(async()=>{
      peakNode=Math.max(peakNode,process.memoryUsage.rss());
      peakPg=Math.max(peakPg,(await procSnapshot()).reduce((a,b)=>a+b.rss,0));
      const r=await admin.query(`SELECT count(*)::int AS connections, count(*) FILTER (WHERE state='active')::int AS active,
        count(*) FILTER (WHERE wait_event_type='Lock')::int AS lock_waits
        FROM pg_stat_activity WHERE application_name='lifehis-slice-1'`);
      poolSnapshots.push(r.rows[0]);
    })().finally(()=>{sampling=null;});
  },1000);
  let attempt;
  try { attempt=await stage(kind,cookies,durationSeconds,true); }
  finally { clearInterval(monitor); await sampling; }
  const cpu=process.cpuUsage(firstCpu);
  const startTicks=new Map(before.map(p=>[p.pid,p.ticks]));
  const after=await procSnapshot();
  const tickDelta=after.reduce((sum,p)=>sum+p.ticks-(startTicks.get(p.pid)??0),0);
  const { samples, errors, elapsed }=attempt;
  if (!samples.length || errors.length) throw Error('Workload failures: '+JSON.stringify(errors));
  if (samples.some(s=>s.calls<1 || s.db<0 || s.dbMax<0 || s.acquire<0)) throw Error('Missing telemetry');
  return {
    kind,vus,warmupSeconds,durationSeconds,elapsedSeconds:Number(elapsed.toFixed(3)),requestCount:samples.length,
    throughputPerSecond:Number((samples.length/elapsed).toFixed(2)),errors,
    latencyMs:metrics(samples.map(s=>s.time)), dbTotalMs:metrics(samples.map(s=>s.db)),
    worstSqlRoundTripMs:Math.max(...samples.map(s=>s.dbMax)), poolAcquireMs:metrics(samples.map(s=>s.acquire)),
    queriesPerRequest:[...new Set(samples.map(s=>s.calls))].sort((a,b)=>a-b),
    requestBytes:metrics(samples.map(s=>s.requestBytes)),responseBytes:metrics(samples.map(s=>s.responseBytes)),
    resource:{nodeAndHarnessCpuPct:Number(((cpu.user+cpu.system)/1e6/elapsed*100).toFixed(2)),
      nodeAndHarnessPeakRssBytes:peakNode, postgresAggregateCpuPct:Number((tickDelta/clockTicks/elapsed*100).toFixed(2)),
      postgresSummedPeakRssBytes:peakPg,poolSamples:poolSnapshots},
  };
}

try {
  await seedRange(1,10000);
  await capturePlans(10000);
  await seedRange(10001,100000);
  await capturePlans(100000);
  const runs=[];
  for (const [kind,vus] of [...readLevels.map(level=>['read',level]),['write',writeVus]]) {
    for (let i=1;i<=repetitions;i++) {
      const row=await repeat(kind,vus);
      runs.push({...row,repetition:i});
      console.log(JSON.stringify({kind,vus,repetition:i,n:row.requestCount,p95:row.latencyMs.p95,queries:row.queriesPerRequest}));
    }
  }
  const reconciliation=(await admin.query(`SELECT
    (SELECT count(*)::int FROM his.patients WHERE first_name='Load' AND mobile='0000001234') AS registrations,
    (SELECT count(*)::int FROM his.encounters) AS encounters,
    (SELECT count(*)::int FROM his.op_visits) AS visits,
    (SELECT count(*)::int FROM his.op_tokens) AS tokens,
    (SELECT count(*)::int FROM his.audit_events) AS audits,
    (SELECT count(*)::int FROM his.registration_commands WHERE token_id IS NOT NULL) AS completed_commands`)).rows[0];
  if (Object.values(reconciliation).some(n=>n!==requestedWrites)) throw Error('Post-load reconciliation failed');
  const dbSettings=(await admin.query(`SELECT name,setting,unit FROM pg_settings WHERE name=ANY($1)
    ORDER BY name`,[['server_version','max_connections','shared_buffers','work_mem','synchronous_commit','fsync','timezone','lc_collate']])).rows;
  const dbSize=(await admin.query('SELECT pg_database_size(current_database())::float AS bytes')).rows[0].bytes;
  const assets=[];
  for (const name of await readdir('web/dist/assets')) {
    const path=resolve('web/dist/assets',name);
    const bytes=(await stat(path)).size;
    assets.push({file:name,rawBytes:bytes,gzipBytes:/\.(css|js)$/.test(name)?gzipSync(await readFile(path)).length:null});
  }
  const migration=await readFile('db/migrations/001_foundation.sql');
  const manifest=await sourceManifest();
  await writeFile(resolve(out,'source-manifest.sha256'),manifest);
  const settings={periodMs,warmupSeconds,durationSeconds,repetitions,readLevels,writeVus,appPoolMax:10,
    mode:'fixed-period localhost, session per worker, structured log output off and instrumentation on',
    sourceFingerprint:sha(manifest),
    sourceCommit:process.env.HIS_BASELINE_COMMIT ?? null,
    migrationSha256:sha(migration)};
  const environment={node:process.version,os:platform(),kernel:release(),arch:arch(),cpu:cpus()[0].model,
    logicalCpus:cpus().length,ramBytes:totalmem(),dbSettings,dbSize,
    database:'native local PostgreSQL and loopback HTTP, same host, no TLS/network latency',
    resourceAccounting:'Node includes API and harness. Postgres summed RSS may count shared pages repeatedly. Pool state sampled once per second.'};
  await writeFile(resolve(out,'query-plans.json'),JSON.stringify(plans,null,2)+'\n');
  await writeFile(resolve(out,'baseline.json'),JSON.stringify({
    settings,environment,syntheticRows:100000,patientRowsBeforeWrites:{MAIN:80002,BRANCH:20001},
    patientRowsFinal:await counts(),searches,runs,reconciliation,requestedWrites,assets,
  },null,2)+'\n');
  console.log('Baseline complete. All writes reconcile. Artifacts at '+out);
} finally {
  await runtime.end();
  await run.stop();
}
