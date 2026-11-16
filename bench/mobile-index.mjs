import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { arch, cpus, release, totalmem } from 'node:os';
import { performance } from 'node:perf_hooks';
import { resolve } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import pg from 'pg';
import { startLocal } from '../scripts/local-runtime.mjs';
import { patientSearchSql } from '../dist/server/repositories/reads.js';

const orderedIndex = 'patients_facility_mobile_uhid_idx';
const compactIndex = 'patients_mobile_lookup_idx';
const strategy = process.env.HIS_MOBILE_STRATEGY ?? 'ordered';
assert.ok(['ordered','compact'].includes(strategy));
const indexName = strategy === 'ordered' ? orderedIndex : compactIndex;
const createIndex = (name, columns) => 'CREATE INDEX ' + name + ' ON his.patients (' + columns + ')';
const orderedSql = createIndex(orderedIndex,'facility_id, mobile, uhid');
const indexSql = strategy === 'ordered' ? orderedSql : createIndex(compactIndex,'mobile');
const out = resolve(process.env.HIS_BENCH_OUT ?? '../work/lifehis-slice1/mobile-index');
const rounds = Number(process.env.HIS_MOBILE_PAIRS ?? 4);
assert.ok(Number.isInteger(rounds) && rounds >= 2 && rounds % 2 === 0);
const generatedRows = 100000;
const timing = {readVus:50,writeVus:10,periodMs:500,measureSeconds:8,warmupSeconds:3};
const criteria = {
  minimumMobileP95ReductionPct:25, maximumHotBufferFraction:.10,
  maximumWriteP95IncreasePct:20, writeP95AbsoluteAllowanceMs:3,
  maximumLogicalWalIncreasePct:25, maximumIndexBytes:6*1024*1024,
  requireEquivalentResultsAndZeroErrors:true,
};
await mkdir(out,{recursive:true});
const p = (values, q) => values.toSorted((a,b)=>a-b)[Math.ceil(values.length*q)-1];
const median = values => {
  const order = values.toSorted((a,b)=>a-b);
  const i = Math.floor(order.length/2);
  return order.length % 2 ? order[i] : (order[i-1]+order[i])/2;
};
const distribution = values => ({p50:p(values,.5),p95:p(values,.95),p99:p(values,.99)});
const queries = [
  {label:'ordinary',mobile:'0001000000',facility:'MAIN'},
  {label:'second',mobile:'0001000160',facility:'MAIN'},
  {label:'shared-family',mobile:'0000000001',facility:'MAIN'},
  {label:'hot',mobile:'0000000999',facility:'MAIN'},
  {label:'hot-branch',mobile:'0000000999',facility:'BRANCH'},
  {label:'miss',mobile:'0000000998',facility:'MAIN'},
];

async function seed(run) {
  // Preserve the 100k row count and original number-generation pattern. A late
  // cohort deliberately exercises a cross-facility, heavily shared number.
  await run.admin.query(`INSERT INTO his.patients
    (facility_id,uhid,first_name,last_name,mobile,age_years,age_as_of,sex,category)
    SELECT CASE WHEN i%5=0 THEN 'BRANCH' ELSE 'MAIN' END,
      'LH-00-' || lpad(i::text,7,'0'),
      CASE WHEN i%40=0 OR i%40=1 THEN 'Anjali' WHEN i%97=3 THEN 'Vivek' ELSE 'Synthetic' END,
      'Load ' || lpad(i::text,7,'0'),
      CASE WHEN i>99744 THEN '0000000999' ELSE lpad((1000000+i/4)::text,10,'0') END,
      18+i%71,'2026-01-01',CASE WHEN i%2=0 THEN 'Female' ELSE 'Male' END,'General'
    FROM generate_series(1,$1::int) AS i`,[generatedRows]);
  await run.admin.query('VACUUM (ANALYZE) his.patients');
}

async function results(run) {
  const corpus = [];
  for (const q of queries) {
    const binds=[q.facility,q.mobile];
    const sql=await run.admin.query(patientSearchSql('mobile'),binds);
    const matches=await run.admin.query('SELECT count(*)::int AS count FROM his.patients WHERE facility_id=$1 AND mobile=$2',binds);
    corpus.push({...q,matches:matches.rows[0].count,expected:sql.rows.slice(0,8).map(x=>x.uhid),hasMore:sql.rows.length>8});
  }
  return corpus;
}

async function fixtureSessions(run,count) {
  const tokens=Array.from({length:count},()=>randomBytes(32).toString('base64url'));
  const hashes=tokens.map(token=>createHash('sha256').update(token).digest('hex'));
  await run.admin.query(`INSERT INTO his.staff_sessions(token_hash,identity_id,expires_at)
    SELECT h.hash,i.id,now()+interval '15 minutes' FROM unnest($1::text[]) WITH ORDINALITY h(hash,n)
    JOIN his.staff_identities i ON i.employee_id='REC01'
    AND i.facility_id=CASE WHEN (h.n-1)%10=0 THEN 'BRANCH' ELSE 'MAIN' END`,[hashes]);
  return tokens.map((x,i)=>({cookie:'lifehis_staff='+x,facility:i%10===0?'BRANCH':'MAIN'}));
}

const registration={firstName:'Measured',lastName:'Synthetic',mobile:'0000000950',age:37,sex:'Other',
  address:'',category:'General',departmentId:'D02',consultantId:'DR01',visitMode:'Walk-in'};
async function exercise(run,sessions,corpus,operation,seconds) {
  const samples=[], errors=[];
  const begin=performance.now();
  const ticks=Math.round(seconds*1000/timing.periodMs);
  await Promise.all(sessions.map(async ({cookie,facility},worker)=>{
    const choices=corpus.filter(q=>q.facility===facility);
    for (let turn=0;turn<ticks;turn++) {
      const next=begin+turn*timing.periodMs+worker*timing.periodMs/sessions.length;
      if (next>performance.now()) await wait(next-performance.now());
      const expected=choices[(turn+worker)%choices.length];
      const search=operation==='read';
      const path=search?'/api/v1/patients/search':'/api/v1/patients/registrations';
      const body=search?{term:expected.mobile}:registration;
      const started=performance.now();
      try {
        const response=await fetch(run.url+path,{method:'POST',signal:AbortSignal.timeout(8000),
          headers:{cookie,'content-type':'application/json','x-his-staff-context':facility+'/REC01',
            ...(!search?{'idempotency-key':randomUUID()}:{})},
          body:JSON.stringify(body)});
        const result=await response.json();
        const duration=performance.now()-started;
        if (response.status!==(search?200:201)) { errors.push(response.status); continue; }
        if (search) {
          assert.deepEqual(result.items.map(row=>row.uhid),expected.expected);
          assert.equal(result.hasMore,expected.hasMore);
        } else {
          assert.ok(result.patient?.id && result.encounterId && result.token?.id);
        }
        const timer=response.headers.get('server-timing') ?? '';
        const db=Number(/(?:^|, )db;dur=([\d.]+)/.exec(timer)?.[1]);
        const dbMax=Number(/dbmax;dur=([\d.]+)/.exec(timer)?.[1]);
        const calls=Number(/queries;desc="(\d+)"/.exec(timer)?.[1]);
        assert.ok(Number.isFinite(db) && Number.isFinite(dbMax));
        assert.equal(calls,search?2:12);
        samples.push({duration,db,dbMax,calls,category:search?expected.label:'registration'});
      } catch (e) { errors.push(e.name); }
    }
  }));
  const elapsedMs=performance.now()-begin;
  const categories={};
  for(const label of new Set(samples.map(s=>s.category))){
    const group=samples.filter(s=>s.category===label);
    categories[label]={count:group.length,latencyMs:distribution(group.map(s=>s.duration))};
  }
  return {offered:ticks*sessions.length,count:samples.length,elapsedMs,
    perSecond:samples.length*1000/elapsedMs,errors,errorRate:errors.length/(ticks*sessions.length),
    latencyMs:distribution(samples.map(s=>s.duration)),dbRoundTripMs:distribution(samples.map(s=>s.db)),
    slowestDbRoundTripMs:Math.max(...samples.map(s=>s.dbMax)),dbCalls:[...new Set(samples.map(s=>s.calls))],categories};
}

async function describe(run,runtime,label) {
  const planCases=[];
  for (const {label:term,facility,mobile} of queries) {
    const plan=await runtime.query('EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) '+patientSearchSql('mobile'),[facility,mobile]);
    planCases.push({term,explain:plan.rows[0]['QUERY PLAN'][0]});
  }
  const indexes=(await run.admin.query(`SELECT indexrelid::regclass::text AS name,pg_relation_size(indexrelid)::float AS bytes
    FROM pg_index WHERE indrelid='his.patients'::regclass ORDER BY 1`)).rows;
  return {label,planCases,indexes};
}

async function withDb(fn) {
  const run=await startLocal({timing:true});
  const runtime=new pg.Client({connectionString:run.runtime});
  try {
    await runtime.connect();
    // The production-style migration may be installed on a fresh cluster.
    // Remove it only in this disposable experiment before loading the fixture.
    await run.admin.query('DROP INDEX IF EXISTS his.'+orderedIndex+',his.'+compactIndex);
    await seed(run);
    return await fn(run,runtime);
  } finally { try { await runtime.end(); } finally { await run.stop(); } }
}

const screening=await withDb(async(run,runtime)=>{
  const observations=[await describe(run,runtime,'none')];
  for (const [label,sql] of [
    ['mobile','CREATE INDEX probe_idx ON his.patients (mobile)'],
    ['facility-mobile','CREATE INDEX probe_idx ON his.patients (facility_id, mobile)'],
    ['facility-mobile-uhid',orderedSql],
  ]) {
    const start=performance.now();
    await run.admin.query(sql);
    const buildMs=performance.now()-start;
    observations.push({...await describe(run,runtime,label),buildMs});
    await run.admin.query('DROP INDEX his.'+(label==='facility-mobile-uhid'?orderedIndex:'probe_idx'));
  }
  return observations;
});

const samples=[];
let environment;
let fixture;
for(let pair=1;pair<=rounds;pair++){
  for(const variant of pair%2 ? ['control','treatment'] : ['treatment','control']){
    await withDb(async(run,runtime)=>{
      if(variant==='treatment') await run.admin.query(indexSql);
      if(!fixture) fixture=await results(run);
      else assert.deepEqual(await results(run),fixture);
      if(!environment){
        const settings=(await run.admin.query(`SELECT name,setting,unit FROM pg_settings
          WHERE name=ANY($1) ORDER BY name`,[['server_version','shared_buffers','work_mem','max_connections','fsync','synchronous_commit','track_io_timing','random_page_cost']])).rows;
        environment={node:process.version,system:release(),arch:arch(),processor:cpus()[0].model,
          cpus:cpus().length,memory:totalmem(),appPoolMax:10,settings,
          sourceCommit:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim()};
      }
      const plans=await describe(run,runtime,variant);
      const reader=await fixtureSessions(run,timing.readVus);
      const writer=await fixtureSessions(run,timing.writeVus);
      assert.equal((await exercise(run,reader,fixture,'read',timing.warmupSeconds)).errors.length,0);
      const read=await exercise(run,reader,fixture,'read',timing.measureSeconds);
      const warmWrite=await exercise(run,writer,fixture,'write',timing.warmupSeconds);
      assert.equal(warmWrite.errors.length,0);
      const {lsn}=(await run.admin.query('SELECT pg_current_wal_insert_lsn() AS lsn')).rows[0];
      const write=await exercise(run,writer,fixture,'write',timing.measureSeconds);
      const {bytes}=(await run.admin.query('SELECT pg_wal_lsn_diff(pg_current_wal_insert_lsn(),$1)::float AS bytes',[lsn])).rows[0];
      const reconciliation=(await run.admin.query(`SELECT
        (SELECT count(*)::int FROM his.patients WHERE first_name='Measured') AS patients,
        (SELECT count(*)::int FROM his.encounters) AS encounters,
        (SELECT count(*)::int FROM his.op_visits) AS visits,
        (SELECT count(*)::int FROM his.op_tokens) AS tokens,
        (SELECT count(*)::int FROM his.audit_events) AS audits,
        (SELECT count(*)::int FROM his.registration_commands WHERE token_id IS NOT NULL) AS commands`)).rows[0];
      assert.equal(read.offered,read.count);
      assert.equal(write.offered,write.count);
      assert.ok(Object.values(reconciliation).every(n=>n===write.count+warmWrite.count));
      const stats=(await run.admin.query(`SELECT s.seq_scan::float,s.seq_tup_read::float,s.idx_scan::float,
        i.heap_blks_read::float,i.heap_blks_hit::float,i.idx_blks_read::float,i.idx_blks_hit::float
        FROM pg_stat_user_tables s JOIN pg_statio_user_tables i USING(relid) WHERE s.schemaname='his' AND s.relname='patients'`)).rows[0];
      const runData={pair,variant,read,write,logicalWalBytes:bytes,logicalWalBytesPerWrite:bytes/write.count,
        reconciliation,plans,stats};
      samples.push(runData);
      console.log(JSON.stringify({pair,variant,readP95:read.latencyMs.p95,writeP95:write.latencyMs.p95,walPerWrite:bytes/write.count}));
    });
  }
}
const summary={};
for(const variant of ['control','treatment']){
  const rows=samples.filter(s=>s.variant===variant);
  summary[variant]=Object.fromEntries(['read','write'].map(op=>[op,{
    count:rows.reduce((n,r)=>n+r[op].count,0),
    errors:rows.reduce((n,r)=>n+r[op].errors.length,0),
    throughput:median(rows.map(r=>r[op].perSecond)),
    latencyMs:Object.fromEntries(['p50','p95','p99'].map(q=>[q,median(rows.map(r=>r[op].latencyMs[q]))])),
    dbRoundTripMs:Object.fromEntries(['p50','p95','p99'].map(q=>[q,median(rows.map(r=>r[op].dbRoundTripMs[q]))])),
  }]));
  summary[variant].walBytesPerWrite=median(rows.map(r=>r.logicalWalBytesPerWrite));
  summary[variant].indexBytes=median(rows.map(r=>r.plans.indexes.find(i=>i.name.endsWith(indexName))?.bytes ?? 0));
}
await writeFile(resolve(out,'mobile-index-experiment.json'),JSON.stringify({
  description:'Matched exact-mobile API and write workloads on independent synthetic PostgreSQL clusters. AB/BA alternates per pair.',
  settings:{timing,rounds,generatedRows,fixtureRows:3,criteria,strategy,indexSql},environment,fixture,screening,samples,summary,
},null,2)+'\n');
