import assert from 'node:assert/strict';
import os from 'node:os';
import {performance} from 'node:perf_hooks';
import {startLocal} from '../scripts/local-runtime.mjs';

const run=await startLocal();
try {
  const db=run.admin;
  console.log(JSON.stringify({node:process.version,os:os.platform(),arch:os.arch(),cpu:os.cpus()[0]?.model,
    postgres:(await db.query('SHOW server_version')).rows[0].server_version,
    methodology:'8 paired samples on one disposable PostgreSQL. Alternate order. Measure BEGIN to COMMIT, no app/browser/human time. Same one-row-independent empty business table shape. Verify each infrastructure afterwards.'}));
  for(let i=0;i<8;i++){
    for(const mode of i%2===0?['manual','automatic']:['automatic','manual']){
      const name='bench_'+mode+'_'+i, business='his.'+name, history='his.z_'+name;
      const create='CREATE TABLE '+business+'(id integer PRIMARY KEY,label text)';
      const manual=[
        "SELECT his.audit_install_metadata('"+business+"')",
        `CREATE TABLE ${history}(event_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,operation text NOT NULL,
        source_table text NOT NULL,record_id jsonb NOT NULL,prior jsonb,after jsonb,actor_id text,actor_name text NOT NULL,
        source_ip inet,provenance text NOT NULL,facility_id text,request_id uuid,db_principal text NOT NULL,
        transaction_id xid8 NOT NULL,occurred_at timestamptz NOT NULL)`,
        "SELECT his.audit_install_metadata('"+history+"')",
        `CREATE TRIGGER deny_history_rewrite BEFORE UPDATE OR DELETE OR TRUNCATE ON ${history}
        FOR EACH STATEMENT EXECUTE FUNCTION his.audit_reject_rewrite()`,
        `CREATE TRIGGER history_capture AFTER INSERT OR UPDATE OR DELETE ON ${business}
        FOR EACH ROW EXECUTE FUNCTION his.audit_capture('id')`,
        `CREATE TRIGGER deny_unaudited_truncate BEFORE TRUNCATE ON ${business}
        FOR EACH STATEMENT EXECUTE FUNCTION his.audit_reject_rewrite()`,
      ];
      const plan=mode==='manual'?manual:["SELECT his.audit_provision('"+business+"',true)"];
      const started=performance.now();
      await db.query('BEGIN');
      await db.query(create);
      for(const query of plan) await db.query(query);
      await db.query('COMMIT');
      const elapsedMs=performance.now()-started;
      const checked=(await db.query('SELECT his.audit_provision($1,false) AS gaps',[business])).rows[0];
      const repeated=(await db.query('SELECT his.audit_provision($1,true) AS gaps',[business])).rows[0];
      assert.deepEqual(checked.gaps,[]);
      assert.deepEqual(repeated.gaps,[]);
      const {rows:[objects]}=await db.query(`SELECT
        (SELECT count(*)::int FROM pg_attribute WHERE attrelid=$1::regclass AND attnum>2 AND NOT attisdropped) AS metadata,
        (SELECT count(*)::int FROM pg_trigger WHERE tgrelid IN($1::regclass,$2::regclass) AND NOT tgisinternal) AS triggers,
        (SELECT count(*)::int FROM pg_attribute WHERE attrelid=$2::regclass AND attnum>0 AND NOT attisdropped) AS history_columns`,[business,history]);
      console.log(JSON.stringify({pair:i+1,mode,setupStatements:plan.length,elapsedMs:Number(elapsedMs.toFixed(3)),
        ...objects,historyTables:1,repeatChanges:repeated.gaps.length,coverage:'pass'}));
    }
  }
}finally{await run.stop();}
