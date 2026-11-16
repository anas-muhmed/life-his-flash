import type { Queryable } from '../db.js';

export interface Appointment {
  id: string;
  patientId: string;
  patientName: string;
  uhid: string;
  consultantId: string;
  consultantName: string;
  day: string;
  slotId: string;
  time: string;
  status: 'Booked' | 'Cancelled' | 'Checked-in';
}
type Slot = {id: string; time: string; booked: boolean};
type Doctor = {id:string; name:string; departmentId:string; availability:string; slots:Slot[]};
type SlotContext = {consultantId:string; departmentId:string; day:string; today:string; lastDay:string; tokenPrefix:string; isOpen:boolean};

const projection = `SELECT a.id,a.patient_id AS "patientId",p.display_name AS "patientName",p.uhid,
  a.consultant_id AS "consultantId",e.display_name AS "consultantName",a.service_day::text AS day,
  s.id AS "slotId",to_char(s.service_day+s.slot_time,'HH24:MI') AS time,a.status
  FROM his.appointments a
  JOIN his.patients p ON (p.facility_id,p.id)=(a.facility_id,a.patient_id)
  JOIN his.employees e ON (e.facility_id,e.id)=(a.facility_id,a.consultant_id)
  JOIN his.schedule_slots s ON (s.facility_id,s.id)=(a.facility_id,a.slot_id)`;

export class SchedulingRepository {
  constructor(private readonly db: Queryable) {}

  async window(facility:string) {
    return (await this.db.query<{today:string; lastDay:string}>(`
      SELECT date::text AS today,(date+13)::text AS "lastDay"
      FROM (SELECT (now() AT TIME ZONE time_zone)::date AS date FROM his.facilities WHERE id=$1) f
    `,[facility]))[0];
  }

  async doctors(facility:string, day:string) {
    return this.db.query<Doctor>(`
      SELECT e.id,e.display_name AS name,e.department_id AS "departmentId",
        CASE WHEN NOT(e.active AND d.active) THEN 'Inactive' ELSE coalesce(cd.availability,'Not scheduled') END AS availability,
        CASE WHEN e.active AND d.active AND cd.availability='Open' THEN COALESCE((
          SELECT jsonb_agg(jsonb_build_object('id',s.id,'time',to_char(s.service_day+s.slot_time,'HH24:MI'),
            'booked',EXISTS(SELECT 1 FROM his.appointments a WHERE a.facility_id=$1 AND a.slot_id=s.id AND a.status<>'Cancelled'))
            ORDER BY s.slot_time)
          FROM his.schedule_slots s WHERE (s.facility_id,s.consultant_id,s.service_day)=(e.facility_id,e.id,$2::date)
        ),'[]'::jsonb) ELSE '[]'::jsonb END AS slots
      FROM his.employees e
      JOIN his.departments d ON (d.facility_id,d.id)=(e.facility_id,e.department_id)
      LEFT JOIN his.consultant_days cd ON (cd.facility_id,cd.consultant_id,cd.service_day)=(e.facility_id,e.id,$2::date)
      WHERE e.facility_id=$1 AND e.is_consultant ORDER BY e.display_name,e.id
    `,[facility,day]);
  }

  list(facility:string, day:string) {
    return this.db.query<Appointment>(projection + ` WHERE a.facility_id=$1 AND a.service_day=$2 ORDER BY s.slot_time,a.created_at,a.id`,[facility,day]);
  }

  async appointment(facility:string, id:string, lock=false) {
    return (await this.db.query<Appointment>(projection + ' WHERE a.facility_id=$1 AND a.id=$2' +
      (lock ? ' FOR UPDATE OF a' : ''),[facility,id]))[0];
  }

  async booking(facility:string, actor:string, key:string) {
    return (await this.db.query<Appointment>(projection + ' WHERE a.facility_id=$1 AND a.booked_by=$2 AND a.booking_key=$3',
      [facility,actor,key]))[0];
  }

  async lock(scope:string) {
    await this.db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[scope]);
  }

  async slot(facility:string, slot:string) {
    return (await this.db.query<SlotContext>(`SELECT consultant_id AS "consultantId", department_id AS "departmentId",
      service_day AS day,today,last_day AS "lastDay",token_prefix AS "tokenPrefix", is_open AS "isOpen" FROM his.scheduling_slot($1,$2)`,[facility,slot]))[0];
  }

  async book(facility:string, patient:string, slot:string, doctor:string, day:string, key:string, actor:string) {
    return (await this.db.query<{id:string}>(`
      INSERT INTO his.appointments(facility_id,patient_id,slot_id,consultant_id,service_day,booking_key,booked_by)
      VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id
    `,[facility,patient,slot,doctor,day,key,actor]))[0].id;
  }

  async setStatus(facility:string, id:string, status:Appointment['status']) {
    await this.db.query('UPDATE his.appointments SET status=$3 WHERE facility_id=$1 AND id=$2',[facility,id,status]);
  }

  async checkInResult(facility:string, appointment:string) {
    return (await this.db.query<{encounterId:string; visitId:string; tokenId:string; code:string}>(`
      SELECT e.id AS "encounterId",v.id AS "visitId",t.id AS "tokenId",t.code
      FROM his.encounters e
      JOIN his.op_visits v ON (v.facility_id,v.encounter_id)=(e.facility_id,e.id)
      JOIN his.op_tokens t ON (t.facility_id,t.visit_id)=(v.facility_id,v.id)
      WHERE e.facility_id=$1 AND e.appointment_id=$2
    `,[facility,appointment]))[0];
  }

  async audit(facility:string, appointment:string, status:Appointment['status'], actor:string, requestId:string) {
    await this.db.query(`INSERT INTO his.appointment_events(facility_id,appointment_id,action,actor_id,correlation_id)
      VALUES ($1,$2,$3,$4,$5)`,[facility,appointment,status,actor,requestId]);
  }
}
