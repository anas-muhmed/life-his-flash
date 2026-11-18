// Local evidence runner. This is deliberately pinned to the 4176 synthetic demo.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtemp, readFile, realpath} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import pg from 'pg';
import {migrate} from './prepare-db.mjs';

const workspace=fileURLToPath(new URL('../../',import.meta.url));
const profile=join(workspace,'work/lifehis-slice1/department-demo');
const data=await realpath(join(profile,'data'));
const port=Number((await readFile(join(data,'postmaster.pid'),'utf8')).split('\n')[3]);
const {bootstrap}=JSON.parse(await readFile(join(profile,'credentials.json'),'utf8'));
const app=await fetch('http://127.0.0.1:4176/ready');
assert.ok(app.ok,'Department demo is not ready');
assert.ok(port>0 && ![35051,41887].includes(port),'Unexpected database port');
const client=new pg.Client({host:'127.0.0.1',port,database:'postgres',user:'postgres',password:bootstrap});
const quote=name=>'"'+name.replaceAll('"','""')+'"';
const qualified=row=>quote(row.schema)+'.'+quote(row.name);

async function inventory(db, schema) {
  return (await db.query(`SELECT c.oid::text, n.nspname AS schema, c.relname AS name, c.relkind AS kind,
    c.relowner::text, coalesce(c.relacl::text,'') AS acl
    FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname=$1 AND left(c.relname,2)='z_' AND c.relkind IN ('r','S','i')
    ORDER BY c.oid`,[schema])).rows;
}

async function snapshots(db,tables) {
  const result={};
  for(const table of tables) {
    const {n,digest}=(await db.query(`SELECT count(*)::int AS n,
      md5(coalesce(string_agg(to_jsonb(row)::text,E'\\n' ORDER BY to_jsonb(row)::text COLLATE "C"),'')) AS digest
      FROM ${qualified(table)} AS row`)).rows[0];
    result[table.name]={n,digest};
  }
  return result;
}

await client.connect();
try {
  const identity=(await client.query(`SELECT current_database() AS database, inet_server_port() AS port,
    current_setting('data_directory') AS data FROM his.facilities LIMIT 1`)).rows[0];
  assert.deepEqual(identity,{database:'postgres',port,data});
  const applied=(await client.query('SELECT filename FROM public.his_migrations ORDER BY filename')).rows.map(r=>r.filename);
  assert.equal(applied.at(-1),'005_department_master.sql','Expected exact pre-migration checkpoint');
  console.log('Target verified:',JSON.stringify(identity));
  if(process.argv[2]!=='--apply') {
    console.log('Read-only target check complete. Pass --apply for backup, migration and reconciliation.');
  } else {
    process.umask(0o077);
    const backup=await mkdtemp(join(profile,'pre-006-'));
    const binaries=join(workspace,'work/ceo-db-query/client/usr/lib/postgresql/18/bin');
    for(const [command,args] of [
      ['pg_dump',['-Fc','-f',join(backup,'postgres.dump')]],
      ['pg_restore',['--list',join(backup,'postgres.dump')]],
    ]) {
      const result=spawnSync(join(binaries,command),args,{stdio:'ignore',env:{
        ...process.env,PGHOST:'127.0.0.1',PGPORT:String(port),PGDATABASE:'postgres',PGUSER:'postgres',
        PGPASSWORD:bootstrap,LD_LIBRARY_PATH:join(binaries,'../../../x86_64-linux-gnu'),
      }});
      assert.equal(result.status,0,`${command} failed, migration stopped`);
    }
    console.log('Backup created; pg_restore --list passed:',join(backup,'postgres.dump'));
    let before,objects,business,businessBefore;
    await migrate(client,async(db,filename,phase)=>{
      assert.equal(filename,'006_single_his_audit_schema.sql');
      if(phase==='before') {
        await db.query("SET LOCAL lock_timeout='5s'");
        business=(await db.query(`SELECT 'his' AS schema, tablename AS name
          FROM pg_tables WHERE schemaname='his' ORDER BY tablename`)).rows;
        for(const table of business) await db.query('LOCK TABLE '+qualified(table)+' IN ACCESS EXCLUSIVE MODE');
        objects=await inventory(db,'audit');
        for(const table of objects.filter(x=>x.kind==='r')) {
          await db.query('LOCK TABLE '+qualified(table)+' IN ACCESS EXCLUSIVE MODE');
        }
        before=await snapshots(db,objects.filter(x=>x.kind==='r'));
        businessBefore=await snapshots(db,business);
      } else {
        const afterObjects=await inventory(db,'his');
        assert.deepEqual(afterObjects,objects.map(row=>({...row,schema:'his'})));
        const after=await snapshots(db,afterObjects.filter(x=>x.kind==='r'));
        assert.deepEqual(after,before);
        assert.deepEqual(await snapshots(db,business),businessBefore);
        console.table(Object.keys(before).map(table=>({table,before:before[table].n,after:after[table].n})));
        console.log('Exact row digests matched across all business and history tables. History OIDs, owners and ACLs matched, including indexes and sequences.');
      }
    });
    console.log('Migration committed.');
  }
} finally {
  await client.end();
}
