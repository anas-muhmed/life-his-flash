import type { Queryable } from '../db.js';

export type QueueAction = 'Call' | 'Skip' | 'Done';
type QueueToken={id:string; code:string; status:'Waiting'|'Called'|'Done'; revision:number};
const scope = `FROM his.op_tokens t
  JOIN his.op_visits v ON (v.facility_id,v.id)=(t.facility_id,t.visit_id)
  JOIN his.encounters e ON (e.facility_id,e.id)=(v.facility_id,v.encounter_id)
  WHERE t.facility_id=$1 AND t.service_day=$2 AND e.consultant_id=$3`;
export class QueueRepository {
  constructor(private readonly db:Queryable) {}

  async token(facility:string, day:string, consultant:string, id:string) {
    return (await this.db.query<QueueToken>(
      'SELECT t.id,t.code,t.status,t.revision '+scope+' AND t.id=$4 FOR UPDATE OF t',
      [facility,day,consultant,id]))[0];
  }

  async firstWithStatus(facility:string, day:string, consultant:string, status:'Waiting'|'Called') {
    return (await this.db.query<{id:string}>(
      'SELECT t.id '+scope+' AND t.status=$4 ORDER BY t.queue_position,t.id LIMIT 1',
      [facility,day,consultant,status]))[0];
  }

  async update(facility:string,id:string,action:QueueAction,actor:string,requestId:string) {
    const status=action==='Call'?'Called':action==='Done'?'Done':'Waiting';
    const saved=(await this.db.query<QueueToken>(`UPDATE his.op_tokens SET status=$3, revision=revision+1,
      queue_position=CASE WHEN $4 THEN nextval('his.op_queue_order') ELSE queue_position END
      WHERE facility_id=$1 AND id=$2 RETURNING id,code,status,revision`,[facility,id,status,action==='Skip']))[0];
    await this.db.query(`INSERT INTO his.op_queue_events(facility_id,token_id,revision,action,actor_id,correlation_id)
      VALUES ($1,$2,$3,$4,$5,$6)`,[facility,id,saved.revision,action,actor,requestId]);
    return saved;
  }
}
