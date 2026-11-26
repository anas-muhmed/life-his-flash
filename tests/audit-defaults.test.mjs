import assert from 'node:assert/strict';
import test from 'node:test';
import { cp,mkdtemp,rm,unlink,writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { startLocal } from '../scripts/local-runtime.mjs';
import { migrate } from '../scripts/prepare-db.mjs';
import { auditTables } from '../scripts/audit-table.mjs';

test('migrations audit new business tables before the first write and honor reviewed history exemptions',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'lifehis-audit-defaults-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const run=await startLocal();
  t.after(()=>run.stop());
  const db=run.admin;
  const directory=pathToFileURL(dir+'/');
  await cp(new URL('../db/migrations/',import.meta.url),directory,{recursive:true});
  const add=(name,sql)=>writeFile(join(dir,name),sql);
  const apply=()=>migrate(db,undefined,{directory});
  const events=async()=> (await db.query('SELECT operation,prior,after FROM his.z_auto_demo ORDER BY event_id')).rows;
  const first='z_test_audit_defaults.sql';
  await add(first,`-- audit-exempt: his.import_example | HIS-100 | Synthetic staging rows are rebuilt.
    -- UTF-8 and semicolon in comments: മലയാളം;
    CREATE TABLE his.auto_demo (id integer PRIMARY KEY, title text);
    INSERT INTO his.auto_demo VALUES (1,'First; floor');
    UPDATE his.auto_demo SET title='Radiology';
    CREATE TABLE import_example (id integer, title text);
    INSERT INTO his.import_example VALUES(1,'Temporary');
  `);
  await apply();
  assert.deepEqual((await events()).map(x=>x.operation),['INSERT','UPDATE']);
  assert.equal((await events())[1].prior.title,'First; floor');
  assert.equal((await events())[1].after.title,'Radiology');
  await apply();
  assert.equal((await events()).length,2);
  const {rows:[stage]}=await db.query(`SELECT to_regclass('his.z_import_example') AS history,
    (SELECT created_user FROM his.import_example) AS creator,
    (SELECT created_at IS NOT NULL FROM his.import_example) AS timestamped,
    (SELECT approval_reference FROM public.his_audit_exemptions WHERE table_name='his.import_example') AS approval`);
  assert.deepEqual(stage,{history:null,creator:'postgres',timestamped:true,approval:'HIS-100'});
  const {rows:[columns]}=await db.query(`SELECT count(*)::int AS n FROM information_schema.columns
    WHERE table_schema='his' AND table_name='import_example' AND column_name=ANY($1)`,
    [['created_user','created_date','created_time','created_ip','updated_by_name','updated_date','updated_time','updated_ip']]);
  assert.equal(columns.n,8);
  const status=async(apply=false)=> (await auditTables(db,{apply})).filter(result=>/^his\.(auto_demo|import_example)$/.test(result.table));
  assert.deepEqual(await status(),[
    {table:'his.auto_demo',status:'ok',objects:[]},
    {table:'his.import_example',status:'exempt',objects:['HIS-100','Synthetic staging rows are rebuilt.']},
  ]);
  assert.deepEqual(await status(true),await status());
  await db.query('SET ROLE his_runtime');
  try {
    await assert.rejects(db.query('DELETE FROM public.his_audit_exemptions'),{code:'42501'});
    await assert.rejects(db.query('DELETE FROM his.z_auto_demo'),{code:'42501'});
  } finally {await db.query('RESET ROLE');}

  const rejected='zz_test_audit_rejected.sql';
  const expectRollback=async(sql,error)=>{
    await add(rejected,sql);
    await assert.rejects(apply(),error);
    assert.deepEqual((await db.query(`SELECT to_regclass('his.rejected') AS business,
      to_regclass('his.z_rejected') AS history,
      EXISTS(SELECT FROM public.his_migrations WHERE filename=$1) AS applied,
      EXISTS(SELECT FROM public.his_audit_exemptions WHERE table_name='his.rejected') AS exception`,[rejected])).rows,
    [{business:null,history:null,applied:false,exception:false}]);
    await unlink(join(dir,rejected));
  };
  await expectRollback('CREATE TABLE his.rejected (description text);',/requires a primary key/);
  await expectRollback('CREATE TABLE his.rejected AS SELECT 1 AS id;',/standalone CREATE TABLE/);
  await expectRollback(`-- audit-exempt: his.rejected |  | missing approval
    CREATE TABLE his.rejected (id int PRIMARY KEY);`,/opening audit exemption/);
  await expectRollback(`-- audit-exempt: his.auto_demo | HIS-101 | late exception
    CREATE TABLE his.rejected (id int PRIMARY KEY);`,/must name a new table/);
  await expectRollback(`-- audit-exempt: his.rejected | HIS-102 | synthetic
    CREATE TABLE his.rejected (id int PRIMARY KEY);
    INSERT INTO his.rejected VALUES ('failure');`,/invalid input syntax/);
  await expectRollback(`CREATE TABLE his.rejected(id int PRIMARY KEY);
    ALTER TABLE his.rejected DISABLE TRIGGER history_capture;`,/Incompatible trigger/);
  await expectRollback('CREATE TABLE his.rejected (id int PRIMARY KEY); COMMIT;',/transaction control/);
  assert.equal((await events()).length,2);
});
