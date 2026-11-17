import assert from 'node:assert/strict';
import { cpus, release, totalmem } from 'node:os';
import { performance } from 'node:perf_hooks';
import { ServiceCenterRepository } from '../dist/server/repositories/service-centers.js';
import { signIn, startLocal } from '../scripts/local-runtime.mjs';

const run=await startLocal({timing:true});
try {
  const cookie=await signIn(run.url,run.staff,'it.admin');
  const path='/api/v1/admin/service-centers';
  await run.admin.query(`INSERT INTO his.service_centers(facility_id,code,name,type,location)
    SELECT 'MAIN','SC-BENCH-'||lpad(n::text,3,'0'),'Benchmark Center '||n,'Clinical','Block A'
    FROM generate_series(1,300) n`);
  await run.admin.query('ANALYZE his.service_centers');
  const request=async (suffix,body)=>{
    const start=performance.now();
    const reply=await fetch(run.url+path+suffix,{method:body?'POST':'GET',
      headers:{cookie,...(body?{'content-type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});
    const data=await reply.json();
    const elapsed=performance.now()-start;
    assert.equal(reply.status,200,JSON.stringify(data));
    return {data,ms:elapsed,timing:reply.headers.get('server-timing')};
  };
  const control='metadata-only', treatment='metadata-and-history';
  const reads=[], comparisons=[];
  function describe(samples) {
    const sorted=samples.map(x=>x.ms).sort((a,b)=>a-b);
    return {samples, p50: sorted[Math.ceil(sorted.length*.5)-1],
      p95:sorted[Math.ceil(sorted.length*.95)-1],p99:sorted[Math.ceil(sorted.length*.99)-1]};
  }
  for(let i=0;i<12;i++) await request('?q=Benchmark');
  for(let i=0;i<3;i++) {
    const samples=[];
    for(let j=0;j<30;j++) {
      const {data,...metrics}=await request('?q=Benchmark');
      assert.equal(data.items.length,25);
      samples.push(metrics);
    }
    reads.push(describe(samples));
  }
  const target=(await request('?q=SC-BENCH-001')).data.items[0];
  const {id,code,name,type}=target;
  let revision=target.revision;
  for(const modes of [[control,treatment],[treatment,control],[control,treatment]]) {
    const pair={};
    for(const mode of modes) {
      const toggle=mode===treatment?'ENABLE':'DISABLE';
      // This runner owns a disposable cluster. Never toggle auditing on a shared database.
      await run.admin.query('ALTER TABLE his.service_centers '+toggle+' TRIGGER history_capture');
      const count=async()=>(await run.admin.query("SELECT count(*)::int n FROM audit.z_service_centers WHERE record_id->>'id'=$1",[id])).rows[0].n;
      const before=await count();
      const samples=[];
      for(let i=0;i<32;i++) {
        const {data,...metrics}=await request('/'+id+'/edit',{code,name,type,revision,location:i%2?'Block B':'Block A'});
        revision=data.revision;
        if (i>=8) samples.push(metrics);
      }
      const events=(await count())-before;
      assert.equal(events,mode===treatment?32:0);
      pair[mode]={...describe(samples),events};
    }
    comparisons.push(pair);
  }
  await run.admin.query('ALTER TABLE his.service_centers ENABLE TRIGGER history_capture');
  const captured=[];
  const repository=new ServiceCenterRepository({query:async(sql,args)=>{
    const result=await run.admin.query('EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) '+sql,args);
    captured.push({sql,args,plan:result.rows[0]['QUERY PLAN'][0]});
    return [];
  }});
  await repository.list('MAIN','Benchmark','');
  await repository.totals('MAIN');
  const settings=(await run.admin.query("SELECT version(),current_setting('shared_buffers') buffers,current_setting('synchronous_commit') durability")).rows[0];
  console.log(JSON.stringify({timestamp:new Date().toISOString(),environment:{cpu:cpus()[0].model,kernel:release(),memory:totalmem(),
    node:process.version,...settings},dataset:'305 centers, 304 MAIN and 1 BRANCH; 300 synthetic list matches',
    methodology:'One closed-loop staff session over loopback; 90 reads in three runs; three paired 24-sample committed edit runs per arm; AB/BA/AB order; 12 read and 8 write warmups per arm; nearest rank; authorization, revision, dependency and metadata paths shared; control disables only snapshot trigger in disposable DB',reads,comparisons,plans:captured},null,2));
} finally { await run.stop(); }
