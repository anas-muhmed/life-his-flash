import { createHash, randomBytes } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { checkPassword, hashPassword } from '../../dist/server/services/auth.js';

const adminViews=['op.registration.view','patient.search','op.appointments.view','op.queue.view'];
const reader='lifehis_department_reader';

export async function configureLocalDemo(lab,customers,operator,password) {
  const passwordHash=await hashPassword(password);
  const aliases={staff:{},company:{'super-admin':operator.login}};
  const {rows:[account]}=await lab.admin.query(
    'SELECT id,password_hash FROM company.operators WHERE login=$1 AND active',[operator.login]);
  if(!account) throw new Error('Synthetic company account not found.');
  if(!(await checkPassword(password,account.password_hash))) {
    await lab.admin.query('BEGIN');
    try {
      await lab.admin.query('UPDATE company.operators SET password_hash=$1 WHERE id=$2',[passwordHash,account.id]);
      await lab.admin.query('DELETE FROM company.sessions WHERE operator_id=$1',[account.id]);
      await lab.admin.query('COMMIT');
    } catch(error) {await lab.admin.query('ROLLBACK');throw error;}
  }

  for(const customer of customers) {
    const suffix=customer.slug==='a'?'':'-b';
    const db=await lab.connect(customer.database);
    try {
      await db.query('BEGIN');
      for(const [prefix,original] of [['it-admin','it.admin'],['reception','reception.one']]) {
        const login=original+'@'+customer.slug+'.pilot.test';
        const {rows:[identity]}=await db.query(
          "SELECT id,password_hash FROM his.staff_identities WHERE facility_id='MAIN' AND login=$1",
          [login]);
        if(!identity) throw new Error('Expected synthetic staff identity was not found.');
        if(!(await checkPassword(password,identity.password_hash))) {
          await db.query('UPDATE his.staff_identities SET password_hash=$1 WHERE id=$2',[passwordHash,identity.id]);
          await db.query('UPDATE his.staff_sessions SET revoked_at=now() WHERE identity_id=$1 AND revoked_at IS NULL',[identity.id]);
        }
        aliases.staff[prefix+suffix]=login;
      }
      await db.query("INSERT INTO his.role_permissions(role_id,permission) SELECT 'it-admin',unnest($1::text[]) ON CONFLICT DO NOTHING",[adminViews]);
      await db.query('COMMIT');
    } catch(error) {await db.query('ROLLBACK');throw error;}
    finally {await db.end();}
  }
  await configureReader(lab,customers.find(customer=>customer.slug==='a').database);
  return aliases;
}

async function configureReader(lab,database) {
  const secretPath=join(lab.directory,'demo-reader-secret');
  await writeFile(secretPath,randomBytes(24).toString('base64url'),{mode:0o600,flag:'wx'}).catch(error=>{
    if(error.code!=='EEXIST') throw error;
  });
  const password=await readFile(secretPath,'utf8');
  if(!/^[A-Za-z0-9_-]{32}$/.test(password)||database!=='pilot_hospital_a') throw new Error('Invalid local reader configuration.');
  const {rowCount}=await lab.admin.query('SELECT 1 FROM pg_roles WHERE rolname=$1',[reader]);
  if(!rowCount) await lab.admin.query(`CREATE ROLE ${reader} LOGIN PASSWORD '${password}'`);
  await lab.admin.query(`GRANT CONNECT ON DATABASE pilot_hospital_a TO ${reader}`);
  const db=await lab.connect(database);
  try {
    await db.query(`ALTER ROLE ${reader} IN DATABASE pilot_hospital_a SET default_transaction_read_only=on;
      GRANT USAGE ON SCHEMA his TO ${reader};
      GRANT SELECT ON his.departments,his.service_centers,his.z_departments,his.z_service_centers TO ${reader}`);
  } finally {await db.end();}
  await writeFile(join(lab.directory,'demo-reader.pgpass'),
    `127.0.0.1:${lab.endpoint.port}:${database}:${reader}:${password}\n`,{mode:0o600});
}

function seedKey(label) {
  const bytes=createHash('sha256').update(label).digest().subarray(0,16);
  bytes[6]=(bytes[6]&15)|64;
  bytes[8]=(bytes[8]&63)|128;
  const h=bytes.toString('hex');
  return [h.slice(0,8),h.slice(8,12),h.slice(12,16),h.slice(16,20),h.slice(20)].join('-');
}

export async function seedLocalDemo(url,password,login) {
  const response=await fetch(url+'/api/v1/auth/sign-in',{method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify({login,password})});
  if(!response.ok) throw new Error('Synthetic seed staff sign-in failed.');
  const cookie=response.headers.get('set-cookie').split(';')[0];
  async function call(path,body,key) {
    const result=await fetch(url+'/api/v1'+path,{method:body===undefined?'GET':'POST',
      headers:{cookie,...(body!==undefined?{'content-type':'application/json'}:{}),...(key?{'idempotency-key':key}:{})},
      body:body===undefined?undefined:JSON.stringify(body)});
    const data=await result.json();
    if(!result.ok) throw new Error('Synthetic fixture request failed at '+path+' (HTTP '+result.status+').');
    return data;
  }
  try {
    const [schedule,options,queue]=await Promise.all([call('/op/schedule'),call('/op/registration-options'),call('/op/queue')]);
    // Preserve today's existing activity and only fill empty workflows.
    if(!queue.items.length) {
      const consultant=options.consultants[0];
      if(consultant) await call('/patients/registrations',{
        firstName:'Sample',lastName:login==='reception'?'Walk-in':'Walk-in B',mobile:'0000041801',age:36,sex:'Other',address:'Synthetic demo',
        category:'General',departmentId:consultant.departmentId,consultantId:consultant.id,visitMode:'Walk-in',
      },seedKey('walk-in:'+schedule.today));
    }
    if(!schedule.appointments.length) {
      const slot=schedule.consultants.flatMap(consultant=>consultant.slots).find(item=>!item.booked);
      const {items}=await call('/patients/search',{term:'LH-00-90001'});
      if(slot && items[0]) await call('/op/appointments',{patientId:items[0].id,slotId:slot.id},seedKey('appointment:'+schedule.today));
    }
  } finally {await fetch(url+'/api/v1/auth/sign-out',{method:'POST',headers:{cookie}});}
}
