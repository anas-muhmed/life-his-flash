import type { Database, Queryable } from '../db.js';
import { DomainError } from '../domain.js';

const invalid=(message:string)=>new DomainError(400,'INVALID_CONFIGURATION',message);
const missing=(message:string)=>new DomainError(404,'CONFIGURATION_NOT_FOUND',message);
const conflict=(message:string)=>new DomainError(409,'CONFIGURATION_CONFLICT',message);
const safeText=(input:string)=>input.trim();
export const soapSections=['Chief Complaints','History of Present Illness','Medication History','Surgical History'] as const;
const builtins=[
  {id:'VT1',code:'NEW',description:'First visit with this consultant',rule:'Auto · first visit',color:'teal'},
  {id:'VT2',code:'FUP',description:'Same consultant within the follow-up window',rule:'Auto · within follow-up',color:'emerald'},
  {id:'VT3',code:'REV',description:'Same consultant after the follow-up window',rule:'Auto · after follow-up',color:'amber'},
] as const;

export type VisitInput={id?:string;code:string;name:string;description:string;color:string;active:boolean;revision:number};
export type SoapInput={id?:string;departmentId:string;consultantId:string|null;section:typeof soapSections[number];
  priority:number;text:string;isDefault:boolean;active:boolean;revision:number};
export type TemplateInput={consultantId:string;weekdays:number[];morningStart:string;morningTokens:number;
  eveningStart:string|null;eveningTokens:number;slotMinutes:number;revision:number};

export class AdministrationConfiguration {
  constructor(private readonly db:Database) {}

  async settings(facility:string) {
    return (await this.db.query(`SELECT coalesce(s.display_name,f.name) AS "displayName",f.time_zone AS "timeZone",
      coalesce(s.follow_up_days,14) AS "followUpDays",coalesce(s.revision,0) AS revision,
      s.updated_by_name AS "updatedBy",s.updated_at AS "updatedAt"
      FROM his.facilities f LEFT JOIN his.hospital_settings s ON s.facility_id=f.id WHERE f.id=$1`,[facility]))[0];
  }

  async saveSettings(facility:string, input:{displayName?:string;followUpDays?:number;revision:number}) {
    const name=input.displayName===undefined?null:safeText(input.displayName);
    if(name==='' || (name===null && input.followUpDays===undefined)) throw invalid('Enter settings to change.');
    return this.db.transaction(async tx=>{
      await this.lock(tx,'settings',facility);
      const [old]=await tx.query<{revision:number}>(`SELECT revision FROM his.hospital_settings WHERE facility_id=$1`,[facility]);
      this.checkRevision(old,input.revision);
      await tx.query(`INSERT INTO his.hospital_settings(facility_id,display_name,follow_up_days) VALUES($1,$2,coalesce($3,14))
        ON CONFLICT(facility_id) DO UPDATE SET display_name=coalesce($2,his.hospital_settings.display_name),
        follow_up_days=coalesce($3,his.hospital_settings.follow_up_days),revision=his.hospital_settings.revision+1`,
        [facility,name,input.followUpDays??null]);
      return {saved:true};
    });
  }

  async visits(facility:string) {
    const custom=await this.db.query<{id:string;name:string}>(`SELECT id,code,name,description,color,active,revision
      FROM his.hospital_visit_types WHERE facility_id=$1 ORDER BY code`,[facility]);
    const base=await this.db.query<{id:string;name:string}>('SELECT id,name FROM his.visit_types');
    return [
      ...builtins.map(type=>({name:base.find(row=>row.id===type.id)?.name??type.code,active:true,revision:0,
        ...type,...custom.find(row=>row.id===type.id),builtin:true})),
      ...custom.filter(row=>!builtins.some(type=>type.id===row.id)).map(row=>({...row,rule:'Manual',builtin:false})),
    ];
  }

  async saveVisit(facility:string,input:VisitInput) {
    const {id,revision,active,color}=input;
    const builtin=builtins.find(type=>type.id===id);
    const code=safeText(input.code).toUpperCase(),name=safeText(input.name),description=safeText(input.description);
    if(!/^[A-Z0-9][A-Z0-9-]{1,15}$/.test(code)||!name) throw invalid('Enter a valid visit code and name.');
    if(builtin && (!active||code!==builtin.code)) throw conflict('The built-in visit type code and active state are fixed.');
    if(!builtin && builtins.some(type=>type.code===code)) throw conflict('A built-in visit type already uses this code.');
    try {
      return await this.db.transaction(async tx=>{
        await this.lock(tx,'visits',facility);
        const [old]=id?await tx.query<{revision:number}>('SELECT revision FROM his.hospital_visit_types WHERE facility_id=$1 AND id=$2',[facility,id]):[];
        if(id && !builtin && !old) throw missing('Visit type not found.');
        this.checkRevision(old,revision);
        const [result]=await tx.query(`INSERT INTO his.hospital_visit_types(facility_id,id,code,name,description,color,active,builtin_id)
          VALUES($1,coalesce($2,'manual-'||gen_random_uuid()::text),$3,$4,$5,$6,$7,$8)
          ON CONFLICT(facility_id,id) DO UPDATE SET code=excluded.code,name=excluded.name,description=excluded.description,
          color=excluded.color,active=excluded.active,revision=his.hospital_visit_types.revision+1 RETURNING id`,
          [facility,id??null,code,name,description,color,active,builtin?.id??null]);
        return result;
      });
    } catch(error) {
      if((error as {code?:string}).code==='23505') throw conflict('This visit type code already exists.');
      throw error;
    }
  }

  async references(facility:string) {
    const departments=await this.db.query(`SELECT id,name,type,active FROM his.departments WHERE facility_id=$1 ORDER BY name`,[facility]);
    const consultants=await this.db.query(`SELECT id,display_name AS name,department_id AS "departmentId",active
      FROM his.employees WHERE facility_id=$1 AND is_consultant ORDER BY display_name`,[facility]);
    return {departments,consultants};
  }

  soap(facility:string) {
    return this.db.query(`SELECT id,department_id AS "departmentId",consultant_id AS "consultantId",section,
      priority,template_text AS text,is_default AS "isDefault",active,revision FROM his.soap_templates
      WHERE facility_id=$1 ORDER BY priority,id`,[facility]);
  }

  async saveSoap(facility:string,input:SoapInput) {
    const {id,departmentId,consultantId,section,priority,isDefault,active,revision}=input;
    const text=safeText(input.text);
    if(!text) throw invalid('Enter template text.');
    return this.db.transaction(async tx=>{
      await this.lock(tx,'soap',facility);
      if(!(await tx.query('SELECT 1 FROM his.departments WHERE facility_id=$1 AND id=$2 AND active',
        [facility,departmentId])).length) throw invalid('Choose an active department in this facility.');
      if(consultantId && !(await tx.query(`SELECT 1 FROM his.employees WHERE facility_id=$1 AND id=$2
        AND department_id=$3 AND active AND is_consultant`,[facility,consultantId,departmentId])).length) {
        throw invalid('Choose a consultant in the selected department.');
      }
      const [old]=id?await tx.query<{revision:number}>(
        'SELECT revision FROM his.soap_templates WHERE facility_id=$1 AND id=$2',[facility,id]):[];
      if(id && !old) throw missing('Template not found.');
      this.checkRevision(old,revision);
      if(isDefault && active) await tx.query(`UPDATE his.soap_templates SET is_default=false,revision=revision+1
        WHERE facility_id=$1 AND department_id=$2 AND consultant_id IS NOT DISTINCT FROM $3 AND section=$4
          AND is_default AND active AND id IS DISTINCT FROM $5::uuid`,[facility,departmentId,consultantId,section,id??null]);
      const values=[facility,departmentId,consultantId,section,priority,text,isDefault,active];
      const [result]=id?await tx.query(`UPDATE his.soap_templates SET department_id=$2,consultant_id=$3,section=$4,
        priority=$5,template_text=$6,is_default=$7,active=$8,revision=revision+1 WHERE facility_id=$1 AND id=$9 RETURNING id`,[...values,id]):
        await tx.query(`INSERT INTO his.soap_templates(facility_id,department_id,consultant_id,section,priority,template_text,is_default,active)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,values);
      return result;
    });
  }

  async schedule(facility:string) {
    const templates=await this.db.query(`SELECT consultant_id AS "consultantId",weekdays,morning_start::text AS "morningStart",
      morning_tokens AS "morningTokens",evening_start::text AS "eveningStart",evening_tokens AS "eveningTokens",
      slot_minutes AS "slotMinutes",revision FROM his.opd_schedule_templates WHERE facility_id=$1`,[facility]);
    const [window]=await this.db.query(`SELECT (now() AT TIME ZONE time_zone)::date::text AS today,
      ((now() AT TIME ZONE time_zone)::date+13)::text AS last FROM his.facilities WHERE id=$1`,[facility]);
    const days=await this.db.query(`SELECT consultant_id AS "consultantId",service_day::text AS date,availability
      FROM his.consultant_days WHERE facility_id=$1 AND service_day BETWEEN $2 AND $3 ORDER BY service_day`,[facility,window.today,window.last]);
    return {templates,days,window};
  }

  async saveSchedule(facility:string,input:TemplateInput) {
    const {consultantId,weekdays,morningStart,morningTokens,eveningStart,eveningTokens,slotMinutes,revision}=input;
    const minutes=(time:string)=>Number(time.slice(0,2))*60+Number(time.slice(3,5));
    const morningEnd=minutes(morningStart)+morningTokens*slotMinutes;
    if(minutes(morningStart)%5 || morningEnd>1440 || (eveningStart===null)!==(eveningTokens===0) ||
        (eveningStart && (minutes(eveningStart)%5 || minutes(eveningStart)<Math.max(morningEnd,720)
           || minutes(eveningStart)+eveningTokens*slotMinutes>1440))) throw invalid('Use five-minute boundaries and non-overlapping sessions within one day.');
    return this.db.transaction(async tx=>{
      await this.lock(tx,'opd',facility);
      await this.checkConsultant(tx,facility,consultantId);
      const [old]=await tx.query<{revision:number}>(
        'SELECT revision FROM his.opd_schedule_templates WHERE facility_id=$1 AND consultant_id=$2',[facility,consultantId]);
      this.checkRevision(old,revision);
      await tx.query(`INSERT INTO his.opd_schedule_templates(facility_id,consultant_id,weekdays,morning_start,morning_tokens,evening_start,evening_tokens,slot_minutes)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(facility_id,consultant_id) DO UPDATE
        SET weekdays=excluded.weekdays,morning_start=excluded.morning_start,morning_tokens=excluded.morning_tokens,
        evening_start=excluded.evening_start,evening_tokens=excluded.evening_tokens,slot_minutes=excluded.slot_minutes,
        revision=his.opd_schedule_templates.revision+1`,
        [facility,consultantId,[...new Set(weekdays)],morningStart,morningTokens,eveningStart,eveningTokens,slotMinutes]);
      return {saved:true};
    });
  }

  async scheduleDay(facility:string,consultantId:string,date:string,operation:'leave'|'open'|'publish') {
    const day=new Date(date+'T00:00:00Z');
    if(!Number.isFinite(day.getTime())||day.toISOString().slice(0,10)!==date) throw invalid('Enter a valid date.');
    return this.db.transaction(async tx=>{
      await this.lock(tx,'opd',facility);
      await this.checkConsultant(tx,facility,consultantId);
      if(!(await tx.query(`SELECT 1 FROM his.facilities WHERE id=$1 AND $2::date BETWEEN
        (now() AT TIME ZONE time_zone)::date AND (now() AT TIME ZONE time_zone)::date+13`,[facility,date])).length) {
        throw invalid('Date is outside the current facility booking window.');
      }
      const keys=[facility,consultantId,date];
      const [current]=await tx.query<{availability:string}>(`SELECT availability FROM his.consultant_days
        WHERE facility_id=$1 AND consultant_id=$2 AND service_day=$3 FOR UPDATE`,keys);
      if(operation==='publish'){
        if(current) throw conflict('This dated roster already exists. Its slots and history were preserved.');
        const [template]=await tx.query<{weekdays:number[]}>(`SELECT weekdays FROM his.opd_schedule_templates
          WHERE facility_id=$1 AND consultant_id=$2`,keys.slice(0,2));
        if(!template?.weekdays.includes(day.getUTCDay()===0?6:day.getUTCDay()-1)) throw conflict('The weekly template has no session for this date.');
        await tx.query("INSERT INTO his.consultant_days(facility_id,consultant_id,service_day,availability) VALUES($1,$2,$3,'Open')",keys);
        await tx.query(`INSERT INTO his.schedule_slots(facility_id,consultant_id,service_day,slot_time)
          SELECT $1,$2,$3,session.start_at+n*make_interval(mins=>p.slot_minutes)
          FROM his.opd_schedule_templates p
          CROSS JOIN LATERAL (VALUES(p.morning_start,p.morning_tokens),(p.evening_start,p.evening_tokens)) session(start_at,tokens)
          CROSS JOIN LATERAL generate_series(0,session.tokens-1) n
          WHERE p.facility_id=$1 AND p.consultant_id=$2`,keys);
      } else if(operation==='leave'){
        if(!current) {
          await tx.query("INSERT INTO his.consultant_days(facility_id,consultant_id,service_day,availability) VALUES($1,$2,$3,'On leave')",keys);
        } else {
          if((await tx.query(`SELECT 1 FROM his.appointments WHERE facility_id=$1 AND consultant_id=$2 AND service_day=$3
            AND status IN ('Booked','Checked-in') LIMIT 1`,keys)).length) throw conflict('Resolve existing appointments before marking leave.');
          if(current.availability!=='Open') throw conflict('Only an open dated roster can be placed on leave.');
          await tx.query("UPDATE his.consultant_days SET availability='On leave' WHERE facility_id=$1 AND consultant_id=$2 AND service_day=$3",keys);
        }
      } else {
        if(current?.availability!=='On leave') throw conflict('This roster is not on leave.');
        await tx.query(`UPDATE his.consultant_days SET availability=CASE WHEN EXISTS(SELECT FROM his.schedule_slots
          WHERE facility_id=$1 AND consultant_id=$2 AND service_day=$3) THEN 'Open' ELSE 'Closed' END
          WHERE facility_id=$1 AND consultant_id=$2 AND service_day=$3`,keys);
      }
      return {saved:true};
    });
  }

  private async checkConsultant(tx:Queryable,facility:string,id:string) {
    if(!(await tx.query('SELECT 1 FROM his.employees WHERE facility_id=$1 AND id=$2 AND active AND is_consultant',[facility,id])).length) {
      throw invalid('Choose an active consultant in this facility.');
    }
  }
  private async lock(tx:Queryable,section:string,facility:string) {
    await tx.query("SELECT pg_advisory_xact_lock(hashtextextended('his:admin:'||$1||':'||$2,0))",[section,facility]);
  }
  private checkRevision(old:{revision:number}|undefined,expected:number) {
    if((old?.revision??0)!==expected) throw conflict('The record changed. Reload before saving.');
  }
}
