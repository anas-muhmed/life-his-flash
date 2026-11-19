import {readFile,realpath} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import pg from 'pg';
import { auditExemptions, auditPasses, hisTableInventory, inspectAudit, isAuditTarget } from './audit-policy.mjs';

export async function auditTables(client, {apply=false}={}) {
  const targets=(await hisTableInventory(client)).map(table=>table.name).filter(isAuditTarget);
  const exemptions=await auditExemptions(client);
  const results=[];
  for(const name of exemptions.keys()) {
    if(!targets.includes(name)) results.push({table:name,status:'blocked',objects:['Exemption target is missing or reserved.']});
  }
  for(const name of targets) {
    await client.query('BEGIN');
    try {
      await client.query("SET LOCAL lock_timeout='3s'");
      const result=await inspectAudit(client,name,{apply,exemption:exemptions.get(name)});
      await client.query('COMMIT');
      results.push(result);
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
    if(results.some(r=>!auditPasses(r))) process.exitCode=1;
  } finally {await client.end();}
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  cli().catch(error=>{console.error(error.message);process.exitCode=1;});
}
