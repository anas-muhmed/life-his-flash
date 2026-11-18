import type { Queryable } from '../db.js';

import { centerTypes } from '../master-rules.js';
export interface CenterFields {
  code: string;
  name: string;
  type: typeof centerTypes[number];
  location: string;
  active: boolean;
}
interface Center extends CenterFields {
  id: string;
  revision: number;
  departments: number;
  services: number;
}

export class ServiceCenterRepository {
  constructor(private readonly db: Queryable) {}

  list(facility: string, search: string, after: string) {
    return this.db.query<Center>(`
      SELECT c.id,c.code,c.name,c.type,c.location,c.active,c.revision,
        (SELECT count(*)::int FROM his.departments d WHERE (d.facility_id,d.service_center_id)=(c.facility_id,c.id)) AS departments,
        (SELECT count(*)::int FROM his.services s WHERE (s.facility_id,s.service_center_id)=(c.facility_id,c.id)) AS services
      FROM his.service_centers c
      WHERE c.facility_id=$1 AND c.code COLLATE "C">$3
        AND (strpos(lower(c.code),lower($2))>0 OR strpos(lower(c.name),lower($2))>0 OR strpos(lower(c.location),lower($2))>0 OR strpos(lower(c.type),lower($2))>0 OR $2='')
      ORDER BY c.code COLLATE "C" LIMIT 26
    `, [facility, search, after]);
  }

  async totals(facility: string) {
    return (await this.db.query<{enabled: number; all: number}>(`
      SELECT count(*) FILTER (WHERE active)::int AS enabled,count(*)::int AS all
      FROM his.service_centers WHERE facility_id=$1
    `, [facility]))[0];
  }

  async lock(facility: string, id: string) {
    return (await this.db.query<{revision: number; active: boolean; code: string}>(`
      SELECT revision,active,code FROM his.service_centers WHERE facility_id=$1 AND id=$2 FOR UPDATE
    `, [facility,id]))[0];
  }

  async create(facility: string, value: CenterFields) {
    return (await this.db.query<{id: string; revision: number}>(`
      INSERT INTO his.service_centers(facility_id,code,name,type,location,active)
      VALUES ($1,$2,$3,$4,$5,$6) RETURNING id,revision
    `, [facility,value.code,value.name,value.type,value.location,value.active]))[0];
  }

  async edit(facility: string, id: string, value: Omit<CenterFields,'active'> & {active?:boolean}) {
    return (await this.db.query<{id: string; revision: number}>(`
      UPDATE his.service_centers SET code=$3,name=$4,type=$5,location=$6,active=coalesce($7,active)
      WHERE facility_id=$1 AND id=$2 RETURNING id,revision
    `, [facility,id,value.code,value.name,value.type,value.location,value.active??null]))[0];
  }

  async setActive(facility: string, id: string, active: boolean) {
    return (await this.db.query<{id: string; revision: number}>(`
      UPDATE his.service_centers SET active=$3 WHERE facility_id=$1 AND id=$2 RETURNING id,revision
    `, [facility,id,active]))[0];
  }
}
