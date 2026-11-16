import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { startLocal, signIn } from '../scripts/local-runtime.mjs';

test('Slice 2 scheduling constraints, transactions, and scoped queue actions', {timeout:120_000}, async t=>{
  const run=await startLocal({timing:true});
  t.after(()=>run.stop());
  const [first,second,branch,viewer]=await Promise.all(['reception.one','reception.two','branch.reception','queue.viewer']
    .map(alias=>signIn(run.url,run.staff,alias)));
  const request=async (path,{actor=first,body,key,post=false,headers={}}={})=>{
    const response=await fetch(run.url+'/api/v1'+path,{method:body || post?'POST':'GET',
      headers:{cookie:actor,...(body?{'content-type':'application/json'}:{}),...(key?{'idempotency-key':key}:{}),...headers},
      body:body?JSON.stringify(body):undefined});
    return {status:response.status,data:await response.json(),timing:response.headers.get('server-timing')};
  };
  const booking='/op/appointments';
  const get=(actor=first,day)=>request('/op/schedule'+(day?'?day='+day:''),{actor});
  const book=(patientId,slotId,actor=first,key=randomUUID())=>request(booking,{actor,key,body:{patientId,slotId}});
  const action=(id,command,actor=first)=>request(booking+'/'+id+'/'+command,{actor,post:true});
  const {data:schedule}=await get();
  const {today}=schedule;
  const doc=id=>schedule.consultants.find(row=>row.id===id);
  const [slot,other,third,fourth]=doc('DR01').slots;
  const [[asha,ravi]]=await Promise.all([request('/patients/search',{body:{term:'0000000001'}}).then(r=>r.data.items)]);
  const query=(sql,args)=>run.admin.query(sql,args);
  const parts=async id=>(await query(`
    SELECT count(DISTINCT e.id)::int AS encounters,count(DISTINCT v.id)::int AS visits,count(DISTINCT q.id)::int AS tokens
    FROM his.encounters e LEFT JOIN his.op_visits v ON v.encounter_id=e.id
    LEFT JOIN his.op_tokens q ON q.visit_id=v.id WHERE e.appointment_id=$1`,[id])).rows[0];
  const one={encounters:1,visits:1,tokens:1}, zero={encounters:0,visits:0,tokens:0};
  const dayAdd=(days)=>new Date(Date.parse(today)+days*86_400_000).toISOString().slice(0,10);
  let won,lost,future;
  await t.test('dated roster, leave, inactive consultant and role/team isolation',async()=>{
    assert.ok(asha.id && ravi.id);
    assert.equal(schedule.lastDay,dayAdd(13));
    assert.equal(doc('DR99').availability,'Inactive');
    assert.equal((await get(first,dayAdd(2))).data.consultants.find(r=>r.id==='DR12').availability,'On leave');
    assert.equal((await get(first,dayAdd(3))).data.consultants.find(r=>r.id==='DR02').availability,'Closed');
    assert.equal((await get(first,dayAdd(14))).data.code,'INVALID_SCHEDULE_DAY');
    assert.equal((await get(first,'2026-02-30')).status,400);
    assert.equal((await get(viewer)).status,403);
    assert.equal((await book(asha.id,slot.id,branch)).data.code,'SLOT_NOT_FOUND');
    const branchSlot=(await get(branch)).data.consultants.find(r=>r.id==='DR01').slots[0];
    assert.equal((await book(asha.id,branchSlot.id,branch)).data.code,'PATIENT_NOT_FOUND');
    assert.equal((await request('/op/schedule',{headers:{'x-his-staff-context':'MAIN:REC02'}})).status,409);
    assert.equal((await book(asha.id,slot.id,viewer)).status,403);
  });
  await t.test('two staff race for one slot, direct DB constraint, same-key retry, and duplicate-day restriction',async()=>{
    const jobs=[{patient:asha,actor:first,actorId:'REC01',key:randomUUID()},
      {patient:ravi,actor:second,actorId:'REC02',key:randomUUID()}];
    const results=await Promise.all(jobs.map(j=>book(j.patient.id,slot.id,j.actor,j.key)));
    assert.deepEqual(results.map(r=>r.status).sort(),[201,409]);
    won={...jobs[results.findIndex(r=>r.status===201)],...results.find(r=>r.status===201).data};
    lost=jobs.find(j=>j.actor!==won.actor);
    assert.equal(results.find(r=>r.status===409).data.code,'SLOT_TAKEN');
    const client=new pg.Client({connectionString:run.runtime});
    await client.connect();
    try {
      await assert.rejects(client.query(`INSERT INTO his.appointments(facility_id,patient_id,consultant_id,service_day,slot_id,booking_key,booked_by)
        VALUES ('MAIN',$1,'DR01',$2,$3,$4,$5)`,[lost.patient.id,today,slot.id,randomUUID(),lost.actorId]),
        {code:'23505',constraint:'appointments_active_slot'});
    } finally { await client.end(); }
    const replay=await book(won.patient.id,slot.id,won.actor,won.key);
    assert.equal(replay.status,200);
    assert.equal(replay.data.replayed,true);
    assert.equal(replay.data.appointment.id,won.appointment.id);
    assert.equal((await book(won.patient.id,other.id,won.actor,won.key)).data.code,'IDEMPOTENCY_CONFLICT');
    assert.equal((await book(won.patient.id,other.id,second)).data.code,'PATIENT_ALREADY_BOOKED');
    assert.equal((await query('SELECT count(*)::int AS n FROM his.appointment_events WHERE appointment_id=$1',[won.appointment.id])).rows[0].n,1);
  });
  await t.test('cancel is scoped and repeatable; committed history remains and frees the slot',async()=>{
    const id=won.appointment.id;
    assert.equal((await action(id,'cancel',branch)).status,404);
    assert.equal((await action(id,'cancel',viewer)).status,403);
    for (const actor of [second,first]) assert.equal((await action(id,'cancel',actor)).data.status,'Cancelled');
    assert.deepEqual(await parts(id),zero);
    assert.equal((await book(won.patient.id,slot.id,won.actor,won.key)).data.appointment.status,'Cancelled');
    assert.equal((await query("SELECT count(*)::int AS n FROM his.appointment_events WHERE appointment_id=$1 AND action='Cancelled'",[id])).rows[0].n,1);
    const replacement=await book(lost.patient.id,slot.id,lost.actor);
    assert.equal(replacement.status,201);
    assert.notEqual(replacement.data.appointment.id,id);
    won=replacement.data;
  });
  await t.test('closed after selection, future check-in, and rollback on an event write failure',async()=>{
    const next=(await get(first,dayAdd(1))).data.consultants.find(row=>row.id==='DR01').slots[0];
    future=(await book(lost.patient.id,next.id)).data.appointment;
    assert.equal((await action(future.id,'check-in')).data.code,'CHECK_IN_WRONG_DAY');
    await query("UPDATE his.consultant_days SET availability='On leave' WHERE facility_id='MAIN' AND consultant_id='DR01' AND service_day=$1",[today]);
    try {
      assert.equal((await book(asha.id,third.id)).data.code,'SLOT_UNAVAILABLE');
      assert.equal((await action(won.appointment.id,'check-in')).data.code,'SLOT_UNAVAILABLE');
    } finally {
      await query("UPDATE his.consultant_days SET availability='Open' WHERE facility_id='MAIN' AND consultant_id='DR01' AND service_day=$1",[today]);
    }
    await query("ALTER TABLE his.appointment_events ADD CONSTRAINT synthetic_rollback_probe CHECK (action <> 'Checked-in')");
    try {
      assert.equal((await action(won.appointment.id,'check-in')).status,500);
      assert.deepEqual(await parts(won.appointment.id),zero);
      assert.equal((await get()).data.appointments.find(x=>x.id===won.appointment.id).status,'Booked');
    } finally {
      await query('ALTER TABLE his.appointment_events DROP CONSTRAINT synthetic_rollback_probe');
    }
  });
  let arrival,competing;
  await t.test('concurrent independent receptionists return the same check-in chain',async()=>{
    const id=won.appointment.id;
    assert.equal((await action(id,'check-in',branch)).status,404);
    assert.equal((await action(id,'check-in',viewer)).status,403);
    const arrivals=await Promise.all([action(id,'check-in',first),action(id,'check-in',second)]);
    assert.deepEqual(arrivals.map(x=>x.status),[200,200]);
    assert.deepEqual(arrivals.map(x=>x.data.replayed).sort(),[false,true]);
    arrival=arrivals[0].data;
    for(const key of ['encounterId','visitId','tokenId','code']) assert.equal(arrival[key],arrivals[1].data[key]);
    assert.deepEqual(await parts(id),one);
    assert.equal((await action(id,'cancel')).data.code,'APPOINTMENT_NOT_BOOKED');
    assert.equal((await book(lost.patient.id,slot.id)).status,409);
    assert.equal((await query("SELECT count(*)::int AS n FROM his.appointment_events WHERE appointment_id=$1 AND action='Checked-in'",[id])).rows[0].n,1);
  });
  await t.test('cancellation and check-in serialize against the same appointment',async()=>{
    const otherPatient=[asha,ravi].find(x=>x.id!==arrival.appointment.patientId);
    const id=(await book(otherPatient.id,other.id)).data.appointment.id;
    const outcomes=await Promise.all([action(id,'check-in',first),action(id,'cancel',second)]);
    assert.deepEqual(outcomes.map(x=>x.status).sort(),[200,409]);
    assert.deepEqual(await parts(id),outcomes[0].status===200?one:zero);
    if(outcomes[0].status===200) competing=outcomes[0].data;
    else {
      const after=(await book(otherPatient.id,fourth.id)).data.appointment.id;
      competing=(await action(after,'check-in')).data;
    }
  });
  await t.test('queue revisions, ordering, permissions and explicit Done',async()=>{
    const command=(tokenId,revision,action,actor=first)=>request('/op/queue/actions',{actor,body:{consultantId:'DR01',tokenId,revision,action}});
    const list=()=>request('/op/queue?consultantId=DR01',{actor:second});
    assert.equal((await command(arrival.tokenId,0,'Call',viewer)).status,403);
    assert.equal((await command(arrival.tokenId,0,'Call',branch)).status,404);
    assert.equal((await command(competing.tokenId,0,'Call next')).data.code,'QUEUE_CHANGED');
    const skipped=await command(arrival.tokenId,0,'Skip');
    assert.equal(skipped.data.status,'Waiting');
    assert.deepEqual((await list()).data.items.map(x=>x.id),[competing.tokenId,arrival.tokenId]);
    assert.equal((await command(arrival.tokenId,0,'Call')).data.code,'TOKEN_CHANGED');
    const calls=await Promise.all([command(competing.tokenId,0,'Call next'),command(arrival.tokenId,1,'Call',second)]);
    assert.deepEqual(calls.map(x=>x.status).sort(),[200,409]);
    const active=calls.find(x=>x.status===200).data;
    const waiting=calls[0].status===200?skipped.data:{id:competing.tokenId,revision:0};
    assert.equal((await list()).data.items[0].status,'Called');
    assert.equal((await command(waiting.id,waiting.revision,'Call')).data.code,'TOKEN_ALREADY_CALLED');
    assert.equal((await command(active.id,active.revision,'Done')).data.status,'Done');
    assert.equal((await command(waiting.id,waiting.revision,'Call next')).data.status,'Called');
    assert.equal((await action(arrival.appointment.id,'check-in')).data.tokenId,arrival.tokenId);
  });
});
