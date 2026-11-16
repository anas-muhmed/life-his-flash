import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { cpus, platform, release, totalmem, availableParallelism } from 'node:os';
import { performance } from 'node:perf_hooks';
import { execFileSync } from 'node:child_process';
import { signIn, startLocal } from '../scripts/local-runtime.mjs';
import { SchedulingRepository } from '../dist/server/repositories/scheduling.js';

const run=await startLocal({timing:true});
const workloadCpuStart=process.cpuUsage();
try {
  const staff=await Promise.all(['reception.one','reception.two'].map(alias=>signIn(run.url,run.staff,alias)));
  async function request(path,actor=0,{post=false,body,key}={}) {
    const start=performance.now();
    const response=await fetch(run.url+'/api/v1'+path,{method:body || post?'POST':'GET',
      headers:{cookie:staff[actor],...(body?{'content-type':'application/json'}:{}),...(key?{'idempotency-key':key}:{})},
      body:body?JSON.stringify(body):undefined});
    const raw=await response.text();
    const data=JSON.parse(raw);
    const end=performance.now();
    const timing=response.headers.get('server-timing') ?? '';
    const duration=name=>Number(timing.match(new RegExp('(?:^|, )'+name+';dur=([0-9.]+)'))?.[1]);
    return {start,end,status:response.status,data,
      sample:{elapsedMs:end-start,responseBytes:Buffer.byteLength(raw),queries:Number(timing.match(/queries;desc="(\d+)"/)?.[1]),
        dbDriverMs:duration('db'),poolAcquireMs:duration('acquire'),
        ...(response.status>=400?{code:data.code}:{})}};
  }
  const num=value=>Number(value.toFixed(3));
  function distribution(samples) {
    const values=samples.toSorted((a,b)=>a-b);
    return Object.fromEntries([50,95,99].map(p=>['p'+p,num(values[Math.ceil(p/100*values.length)-1])]));
  }
  function summary(entries,{status,code,select=()=>true}={}) {
    const rows=entries.filter(select);
    const unexpected=rows.filter(item=>item.status!==status || (code && item.data.code!==code)).length;
    const samples=rows.map(({sample,status})=>({status,...sample}));
    assert.ok(samples.every(sample=>Object.values(sample).every(value=>typeof value!=='number' || Number.isFinite(value))));
    const elapsed=Math.max(...entries.map(x=>x.end))-Math.min(...entries.map(x=>x.start));
    return {count:rows.length,statuses:Object.fromEntries([...new Set(rows.map(r=>r.status))].map(k=>[k,rows.filter(r=>r.status===k).length])),
      unexpected,errorRate:unexpected/rows.length,elapsedGroupMs:num(elapsed),
      requestsPerSecond:num(rows.length*1000/elapsed),
      httpMs:distribution(samples.map(s=>s.elapsedMs)),dbDriverMs:distribution(samples.map(s=>s.dbDriverMs)),
      poolAcquireMs:distribution(samples.map(s=>s.poolAcquireMs)),
      responseBytes:[...new Set(samples.map(s=>s.responseBytes))].sort((a,b)=>a-b),queryCounts:[...new Set(samples.map(s=>s.queries))].sort((a,b)=>a-b),samples};
  }
  const schedulePath='/op/schedule', apptPath='/op/appointments';
  const {today,consultants}= (await request(schedulePath)).data;
  const slots=consultants.filter(row=>row.availability==='Open').flatMap(row=>row.slots.map(slot=>({...slot,doctor:row.id})));
  const insert=await run.admin.query(`INSERT INTO his.patients(facility_id,uhid,first_name,last_name,mobile,age_years,age_as_of,sex,category)
    SELECT 'MAIN','LH-BENCH-'||n,'Benchmark '||n,'Synthetic','0000000000',35,CURRENT_DATE,'Other','General'
    FROM generate_series(1,24) n RETURNING id`);
  const ids=insert.rows.map(row=>row.id);
  const booking=(slotId,patientId,actor,key=randomUUID())=>request(apptPath,actor,{body:{slotId,patientId},key});
  const action=(id,verb,actor=0)=>request(apptPath+'/'+id+'/'+verb,actor,{post:true});
  const queue=(row,action)=>request('/op/queue/actions',0,{body:{consultantId:row.consultantId,tokenId:row.id,revision:row.revision,action}});
  for(let n=0;n<12;n++) assert.equal((await request(schedulePath+'?day='+today,n%2)).status,200);
  const bookingRace=[],arrivals=[],cancel=[],tokens=[];
  for (let i=0;i<slots.length;i++) {
    const attempt=await Promise.all([booking(slots[i].id,ids[i*2],0),booking(slots[i].id,ids[i*2+1],1)]);
    assert.deepEqual(attempt.map(r=>r.status).sort(),[201,409]);
    bookingRace.push(...attempt);
    let id=attempt.find(r=>r.status===201).data.appointment.id;
    if(i%4===0) {
      const cancellation=await action(id,'cancel',1);
      assert.equal(cancellation.status,200);
      cancel.push(cancellation);
      const replacement=await booking(slots[i].id,ids[i*2],0);
      assert.equal(replacement.status,201);
      id=replacement.data.appointment.id;
    }
    const checked=await Promise.all([action(id,'check-in',0),action(id,'check-in',1)]);
    assert.deepEqual(checked.map(r=>r.status),[200,200]);
    assert.deepEqual(checked.map(r=>r.data.replayed).sort(),[false,true]);
    assert.equal(checked[0].data.tokenId,checked[1].data.tokenId);
    arrivals.push(...checked);
    tokens.push({id:checked[0].data.tokenId,consultantId:slots[i].doctor,revision:0});
  }
  const queueCommands=[];
  for(const token of tokens) {
    const called=await queue(token,'Call next');
    assert.equal(called.status,200);
    const done=await queue({...token,revision:called.data.revision},'Done');
    assert.equal(done.status,200);
    queueCommands.push(called,done);
  }

  const reads={};
  for (const workers of [1,2]) {
    const completed=[];
    for (let round=0; round<3;round++) {
      const samples=(await Promise.all(Array.from({length:workers},(_,actor)=>(async()=>{
        const sequential=[];
        for(let n=0;n<24;n++) sequential.push(await request(schedulePath+'?day='+today,actor));
        return sequential;
      })()))).flat();
      const outcome=summary(samples,{status:200});
      assert.equal(outcome.unexpected,0);
      completed.push(outcome);
    }
    reads[workers]=completed;
  }
  const workloadClientCpuMicros=process.cpuUsage(workloadCpuStart);
  const workloadProcessPeakRssKiB=process.resourceUsage().maxRSS;
  const options={status:200};
  const plan=async(sql,params)=>({sql,params,
    result:(await run.admin.query('EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) '+sql,params)).rows[0]['QUERY PLAN'][0]});
  await run.admin.query('ANALYZE');
  const explain=new SchedulingRepository({query:async(sql,params)=>[await plan(sql,params)]});
  const [schedulePlan,appointmentPlan]=await Promise.all([explain.doctors('MAIN',today),explain.list('MAIN',today)]);
  const indexProbe=await plan("SELECT id FROM his.appointments WHERE facility_id=$1 AND slot_id=$2 AND status<>'Cancelled'",['MAIN',slots[0].id]);
  const counts=(await run.admin.query(`
    SELECT (SELECT count(*)::int FROM his.patients) patients,
      (SELECT count(*)::int FROM his.consultant_days) consultant_days,
      (SELECT count(*)::int FROM his.schedule_slots) slots,
      (SELECT count(*)::int FROM his.appointments) appointments,
      (SELECT count(*)::int FROM his.appointment_events) appointment_events,
      (SELECT count(*)::int FROM his.encounters) encounters,
      (SELECT count(*)::int FROM his.op_visits) visits,
      (SELECT count(*)::int FROM his.op_tokens) tokens,
      (SELECT count(*)::int FROM his.op_queue_events) queue_events`)).rows[0];
  assert.deepEqual(counts,{patients:27,consultant_days:56,slots:224,appointments:15,appointment_events:30,
    encounters:12,visits:12,tokens:12,queue_events:24});
  const settings=(await run.admin.query("SELECT name,setting,unit FROM pg_settings WHERE name IN ('max_connections','shared_buffers','synchronous_commit','jit') ORDER BY name")).rows;
  const indexes=(await run.admin.query(`SELECT indexname,indexdef,pg_relation_size(('his.'||quote_ident(indexname))::regclass)::int bytes
    FROM pg_indexes WHERE schemaname='his' AND tablename='appointments' ORDER BY indexname`)).rows;
  const report={timestamp:new Date().toISOString(),
    environment:{node:process.version,npm:execFileSync('npm',['--version'],{encoding:'utf8'}).trim(),
      postgres:(await run.admin.query('SELECT version()')).rows[0].version,
      platform:platform(),kernel:release(),cpu:cpus()[0].model,availableParallelism:availableParallelism(),memoryBytes:totalmem(),
      settings,transport:'HTTP/1.1 loopback to Fastify, PostgreSQL TCP loopback, fixture staff cookies, no Chrome'},
    dataset:{today,populatedPatients:24,finalRows:counts,appointmentIndexes:indexes},
    method:{warmup:12,readRounds:3,readsPerWorkerPerRound:24,clock:'fetch through decoded JSON; 1 or 2 independently signed-in workers',
      timedWrites:'12 rounds in separate groups by slot: two different booking actors/patients, two check-in actors; 3 cancellations; 12 Call next and 12 Done',
      percentiles:'nearest rank; driver sum includes round trips, transaction SQL and possibly overlaps for parallel queries; not server-side SQL time',
      rates:'expected HTTP 409 is a business result. Group envelope for writes includes time spent on interleaved operations. Only read rates are sustained over a single endpoint.'},
    processUsage:{workloadClientCpuMicros,workloadProcessPeakRssKiB,scope:'Shared Fastify and HTTP generator Node process. PostgreSQL process excluded.'},
    reads,
    writes:{bookingWon:summary(bookingRace,{status:201,select:r=>r.status===201}),
      bookingOccupied:summary(bookingRace,{status:409,code:'SLOT_TAKEN',select:r=>r.status===409}),
      checkInCreated:summary(arrivals,{...options,select:r=>!r.data.replayed}),
      checkInReplayed:summary(arrivals,{...options,select:r=>r.data.replayed}),
      cancel:summary(cancel,options),queue:summary(queueCommands,options)},
    plans:{schedule: schedulePlan[0], appointmentList:appointmentPlan[0], slotLookup:indexProbe}};
  console.log(JSON.stringify(report,null,2));
} finally {
  await run.stop();
}
