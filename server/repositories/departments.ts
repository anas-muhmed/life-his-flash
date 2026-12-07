import type { Queryable } from '../db.js';

export interface DepartmentFields {
  code: string;
  name: string;
  type: 'Clinical'|'Diagnostic'|'Non-clinical'|'Non-Clinical'|null;
  scId: string;
  hod: string;
}
interface Department extends Omit<DepartmentFields,'type'|'scId'> {
  id: string;
  type: DepartmentFields['type']|null;
  scId: string|null;
  centerName: string|null;
  active: boolean;
  revision: number;
  staffCount: number;
}

export class DepartmentRepository {
  constructor(private readonly db: Queryable) {}

  list(facility: string, search: string, after: string) {
    return this.db.query<Department>(`
      SELECT d.id,d.code,d.name,d.type,d.hod,d.service_center_id AS "scId",
             c.name AS "centerName",d.active,d.revision,
             (SELECT count(*)::int FROM his.employees e WHERE (e.facility_id,e.department_id)=(d.facility_id,d.id)) AS "staffCount"
      FROM his.departments d
      LEFT JOIN his.service_centers c ON (c.facility_id,c.id)=(d.facility_id,d.service_center_id)
      WHERE d.facility_id=$1 AND d.code COLLATE "C">$3
        AND ($2='' OR strpos(lower(d.code),lower($2))>0 OR strpos(lower(d.name),lower($2))>0
          OR strpos(lower(d.hod),lower($2))>0 OR strpos(lower(d.type),lower($2))>0 OR strpos(lower(c.name),lower($2))>0)
      ORDER BY d.code COLLATE "C" LIMIT 26`,[facility,search,after]);
  }

  async totals(facility: string) {
    return (await this.db.query<{enabled:number;all:number}>(`
      SELECT count(*) FILTER (WHERE active)::int AS enabled,count(*)::int AS all
      FROM his.departments WHERE facility_id=$1`,[facility]))[0];
  }

  centers(facility: string) {
    return this.db.query<{id:string;code:string;name:string;active:boolean}>(`
      SELECT id,code,name,active FROM his.service_centers WHERE facility_id=$1 ORDER BY code`,[facility]);
  }

  async eligibleCenter(facility: string, id: string) {
    return (await this.db.query<{id:string}>(`
      SELECT id FROM his.service_centers WHERE facility_id=$1 AND id=$2 AND active FOR SHARE`,[facility,id]))[0];
  }

  async lock(facility: string, id: string) {
    return (await this.db.query<{revision:number;active:boolean;scId:string|null;type:string|null;code:string}>(`
      SELECT revision,active,service_center_id AS "scId",type,code
      FROM his.departments WHERE facility_id=$1 AND id=$2 FOR UPDATE`,[facility,id]))[0];
  }

  async create(facility: string, fields: DepartmentFields, active: boolean) {
    return (await this.db.query<{id:string;revision:number}>(`
      INSERT INTO his.departments(facility_id,id,code,name,type,service_center_id,hod,active)
      VALUES ($1,'D'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,19)),$2,$3,$4,$5,$6,$7) RETURNING id,revision`,
      [facility,fields.code,fields.name,fields.type,fields.scId,fields.hod,active]))[0];
  }

  async edit(facility: string, id: string, fields: DepartmentFields, active?:boolean) {
    return (await this.db.query<{id:string;revision:number}>(`
      UPDATE his.departments SET code=$3,name=$4,type=$5,service_center_id=$6,hod=$7,active=coalesce($8,active)
      WHERE facility_id=$1 AND id=$2 RETURNING id,revision`,
      [facility,id,fields.code,fields.name,fields.type,fields.scId,fields.hod,active??null]))[0];
  }

  async setActive(facility: string, id: string, active: boolean) {
    return (await this.db.query<{id:string;revision:number}>(`
      UPDATE his.departments SET active=$3 WHERE facility_id=$1 AND id=$2 RETURNING id,revision`,[facility,id,active]))[0];
  }
}
