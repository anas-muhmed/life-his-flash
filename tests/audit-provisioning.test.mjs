import assert from 'node:assert/strict';
import test from 'node:test';
import pg from 'pg';
import {startLocal} from '../scripts/local-runtime.mjs';
import {auditTables} from '../scripts/audit-table.mjs';

test('audit-table detects gaps, repairs supported tables, preserves history and fails closed',async t=>{
  const run=await startLocal();
  t.after(()=>run.stop());
  const db=run.admin;
  const sql=(text,values)=>db.query(text,values);
  const count=async()=> (await sql('SELECT count(*)::int n FROM his.z_demo_examples')).rows[0].n;
  const baseline=await auditTables(db);
  assert.ok(baseline.length>=20);
  assert.deepEqual(baseline.filter(r=>r.status!=='ok'),[]);
  await sql(`CREATE TABLE his.demo_examples(id integer PRIMARY KEY, label text, created_user text);
    CREATE TABLE his.demo_incompatible (id integer PRIMARY KEY, created_user integer);
    CREATE TABLE his.demo_no_key(label text);
    GRANT SELECT, INSERT, UPDATE, DELETE ON his.demo_examples TO his_runtime`);
  assert.equal((await auditTables(db)).find(r=>r.table==='his.demo_examples').status,'missing');
  const applied=await auditTables(db,{apply:true});
  assert.equal(applied.find(r=>r.table==='his.demo_examples').status,'provisioned');
  assert.equal(applied.find(r=>r.table==='his.demo_incompatible').status,'blocked');
  assert.equal(applied.find(r=>r.table==='his.demo_no_key').status,'blocked');
  await assert.rejects(sql("SELECT his.audit_provision('his.z_demo_examples'::regclass,true)"),/Unsupported audit target/);
  await sql("INSERT INTO his.demo_examples(id,label) VALUES (1,'initial'); UPDATE his.demo_examples SET label='changed'; DELETE FROM his.demo_examples");
  const records=(await sql('SELECT operation,prior,after,actor_id,source_ip FROM his.z_demo_examples ORDER BY event_id')).rows;
  assert.deepEqual(records.map(r=>r.operation),['INSERT','UPDATE','DELETE']);
  assert.equal(records[2].prior.label,'changed');
  assert.equal(records[2].after,null);
  assert.equal(records[0].actor_id,null);
  assert.equal(records[0].source_ip,'127.0.0.1');
  await sql('ALTER TABLE his.demo_examples ADD COLUMN extra text');
  assert.equal((await auditTables(db,{apply:true})).find(r=>r.table==='his.demo_examples').status,'ok');
  assert.equal(await count(),3);
  await sql("ALTER TABLE his.z_demo_examples ADD CHECK (after->>'label' IS DISTINCT FROM 'blocked')");
  await assert.rejects(sql("INSERT INTO his.demo_examples(id,label) VALUES (1,'blocked')"),{code:'23514'});
  assert.equal((await sql('SELECT count(*)::int n FROM his.demo_examples')).rows[0].n,0);
  await sql('SET ROLE his_runtime');
  try {
    await assert.rejects(sql('INSERT INTO his.z_demo_examples(operation) VALUES (\'INSERT\')'),{code:'42501'});
    await assert.rejects(sql('TRUNCATE his.demo_examples'),{code:'42501'});
    await assert.rejects(sql('ALTER TABLE his.demo_examples DISABLE TRIGGER history_capture'),{code:'42501'});
  } finally {await sql('RESET ROLE');}
  assert.equal(await count(),3);
  const socketless=new pg.Client({connectionString:run.runtime});
  await socketless.connect();
  try {
    await socketless.query('BEGIN');
    await socketless.query("SELECT set_config('his.verified_actor',$1,true)",[
      JSON.stringify({id:'IT01',name:'Synthetic actor without address',facility:'MAIN'}),
    ]);
    await socketless.query("INSERT INTO his.demo_examples(id,label,extra) VALUES (4,'added column','captured')");
    await socketless.query('COMMIT');
  } finally {await socketless.end();}
  const row=(await sql("SELECT source_ip,actor_id,after->>'extra' AS extra FROM his.z_demo_examples ORDER BY event_id DESC LIMIT 1")).rows[0];
  assert.deepEqual(row,{source_ip:null,actor_id:'IT01',extra:'captured'});
  await sql('CREATE TABLE his.demo_partitioned(id integer PRIMARY KEY) PARTITION BY RANGE(id)');
  assert.equal((await auditTables(db)).find(row=>row.table==='his.demo_partitioned').status,'blocked');
});
