// Upgrade an isolated sibling of the stopped synthetic Department demo.
// Never starts or migrates department-demo itself.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {cp,mkdir,readdir,readFile,realpath,stat} from 'node:fs/promises';
import net from 'node:net';
import {resolve} from 'node:path';
import pg from 'pg';
import {makeApp} from '../dist/server/app.js';
import {migrate} from './prepare-db.mjs';

const migrations=(await readdir(new URL('../db/migrations/',import.meta.url))).filter(name=>name.endsWith('.sql')).sort();
assert.equal(migrations.at(-1),'009_admin_configuration.sql','Use the original worktree for the approved 4177 preview.');

const root=resolve('../work/lifehis-slice1');
const source=resolve(root,'department-demo');
const preview=resolve(root,'batch1-dev');
const postgres=resolve('node_modules/@embedded-postgres/linux-x64/native/bin/pg_ctl');
const data=resolve(preview,'data');
const rootCheck=await realpath(root);
assert.equal(root,rootCheck,'Expected canonical local workspace path');
const ownerRecovery=process.env.HIS_PREVIEW_RECOVER==='1';
const status=path=>spawnSync(postgres,['-D',path,'status'],{encoding:'utf8'}).status;

if(!(await stat(preview).catch(()=>null))) {
  assert.ok(!ownerRecovery,'Existing v16 profile is missing. Recovery stopped.');
  assert.equal(status(resolve(source,'data')),3,'Stop the source synthetic profile before taking the checkpoint.');
  // The stopped source is the pristine checkpoint. Copy physical data into a
  // separate mode-0700 directory, bypassing any stale process PID file.
  await mkdir(preview,{mode:0o700});
  await cp(resolve(source,'data'),data,{recursive:true,verbatimSymlinks:true,
    filter:path=>!path.endsWith('/postmaster.pid')});
  await cp(resolve(source,'credentials.json'),resolve(preview,'credentials.json'));
  console.log('Checkpoint: stopped department-demo retained; new physical copy in batch1-dev.');
}
assert.equal(await realpath(data),data,'Unexpected development database directory');
const state=status(data);
const reuse=ownerRecovery && state===0;
assert.ok(reuse || state===3,'The preview database is already running or could not be identified.');
let port;
if(reuse) {
  const pidfile=(await readFile(resolve(data,'postmaster.pid'),'utf8')).split('\n');
  assert.equal(pidfile[1],data);
  port=Number(pidfile[3]);
  assert.ok(Number.isInteger(port) && port>0 && port<65536);
} else {
  const server=net.createServer();
  await new Promise((yes,no)=>server.once('error',no).listen(0,'127.0.0.1',yes));
  port=server.address().port;
  await new Promise(resolve=>server.close(resolve));
  const start=spawnSync(postgres,['-D',data,'-l',resolve(preview,'postgres.log'),'-o',`-h 127.0.0.1 -p ${port} -k ''`,'-w','start'],{stdio:'inherit'});
  assert.equal(start.status,0,'Could not start development database');
}
const stopPostgres=()=>{
  if(!reuse) spawnSync(postgres,['-D',data,'-m','fast','-w','stop'],{stdio:'inherit'});
};
const {bootstrap,runtime}=JSON.parse(await readFile(resolve(preview,'credentials.json'),'utf8'));
const db=new pg.Client({host:'127.0.0.1',port,user:'postgres',database:'postgres',password:bootstrap});
let app;
try {
  await db.connect();
  const {rows:[identity]}=await db.query("SELECT current_setting('data_directory') AS path, current_database() AS database");
  assert.equal(identity.path,data);
  const before=(await db.query('SELECT filename FROM public.his_migrations ORDER BY filename')).rows;
  const originalHistory=async()=> {
    const names=(await db.query("SELECT tablename FROM pg_tables WHERE schemaname='his' AND left(tablename,2)='z_' ORDER BY tablename")).rows;
    const snapshots={};
    for(const {tablename} of names) {
      assert.match(tablename,/^z_[a-z_]+$/);
      const row=(await db.query(`SELECT count(*)::int AS n,max(event_id)::text AS last,
        md5(coalesce(string_agg(to_jsonb(r)::text,E'\\n' ORDER BY event_id),'')) AS digest FROM his.${tablename} r`)).rows[0];
      snapshots[tablename]=row;
    }
    return snapshots;
  };
  const snapshot=await originalHistory();
  console.log('Before upgrade:',before.at(-1)?.filename,Object.keys(snapshot).length,'histories',Object.values(snapshot).reduce((total,row)=>total+row.n,0),'events');
  const department=async()=> (await db.query(`SELECT id,facility_id,code,name,active FROM his.departments
    WHERE facility_id='MAIN' AND code='TEST-DEPARTMENT'`)).rows;
  const record=await department();
  assert.equal(record.length,1);
  if(ownerRecovery) assert.equal(before.at(-1)?.filename,'009_admin_configuration.sql','Unexpected v16 demo migration version. Recovery stopped.');
  else await migrate(db);
  assert.deepEqual(await department(),record);
  for(const [table,prior] of Object.entries(snapshot)){
    const {rows:[row]}=await db.query(`SELECT count(*)::int AS n,
      md5(coalesce(string_agg(to_jsonb(r)::text,E'\\n' ORDER BY event_id),'')) AS digest
      FROM his.${table} r WHERE event_id<=$1`,[prior.last]);
    assert.deepEqual(row,{n:prior.n,digest:prior.digest});
  }
  const after=await originalHistory();
  await db.end();
  console.log('After upgrade:',Object.keys(after).length,'histories',Object.values(after).reduce((total,row)=>total+row.n,0),
    'events; all prior rows match and TEST-DEPARTMENT retained.');
  const url=new URL('postgresql://lifehis_app@127.0.0.1/postgres');
  url.port=String(port);
  url.password=runtime;
  app=await makeApp({databaseUrl:url.href,staticPath:resolve('web/dist'),logger:false});
  console.log('Preview:',await app.listen({host:process.env.HIS_PREVIEW_HOST||'127.0.0.1',port:4177}));
  const stop=async()=>{
    await app.close();
    stopPostgres();
  };
  process.once('SIGINT',()=>void stop());
  process.once('SIGTERM',()=>void stop());
} catch(error){
  await db.end().catch(()=>{});
  await app?.close();
  stopPostgres();
  throw error;
}
