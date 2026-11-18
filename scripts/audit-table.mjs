import {readFile,realpath} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import pg from 'pg';

export async function auditTables(client, {apply=false}={}) {
  const {rows: targets}=await client.query(`
    SELECT c.oid::regclass::text AS name FROM pg_class c
    JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='his' AND c.relkind IN ('r','p') AND NOT c.relispartition
      AND left(c.relname,2)<>'z_'
      AND c.relname NOT IN ('audit_events','appointment_events','op_queue_events')
    ORDER BY c.relname`);
  const results=[];
  for(const {name} of targets) {
    await client.query('BEGIN');
    try {
      await client.query("SET LOCAL lock_timeout='3s'");
      const {rows:[row]}=await client.query('SELECT his.audit_provision($1::regclass,$2) AS missing',[name,apply]);
      await client.query('COMMIT');
      results.push({table:name,status:row.missing.length===0?'ok':apply?'provisioned':'missing',objects:row.missing});
    } catch (error) {
      await client.query('ROLLBACK');
      results.push({table:name,status:'blocked',objects:[error.message]});
    }
  }
  return results;
}

async function cli() {
  const [mode='check',profile='batch1-dev',target]=process.argv.slice(2);
  if(mode==='sql' && /^his\.[a-z][a-z0-9_]{0,60}$/.test(profile) && !target) {
    console.log(`SELECT his.audit_provision('${profile}'::regclass, true);`);
    return;
  }
  if(!['check','apply'].includes(mode) || !['audit-dev','batch1-dev'].includes(profile) || target) {
    throw new Error('Usage: npm run audit-table -- [check|apply] [batch1-dev|audit-dev], or npm run audit-table -- sql his.example_records');
  }
  const directory=await realpath(resolve('../work/lifehis-slice1',profile,'data'));
  const port=Number((await readFile(resolve(directory,'postmaster.pid'),'utf8')).split('\n')[3]);
  const {bootstrap}=JSON.parse(await readFile(resolve(directory,'../credentials.json'),'utf8'));
  const client=new pg.Client({host:'127.0.0.1',port,database:'postgres',user:'postgres',password:bootstrap});
  await client.connect();
  try {
    const {rows:[identity]}=await client.query("SELECT current_setting('data_directory') AS path");
    if(identity.path!==directory) throw new Error('Database does not match the selected synthetic workspace profile.');
    const results=await auditTables(client,{apply:mode==='apply'});
    for(const result of results) console.log(result.status,result.table,result.objects.join(', '));
    if(results.some(r=>!['ok','provisioned'].includes(r.status))) process.exitCode=1;
  } finally {await client.end();}
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  cli().catch(error=>{console.error(error.message);process.exitCode=1;});
}
