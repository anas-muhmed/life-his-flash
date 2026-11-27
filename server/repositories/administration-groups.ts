import type { Queryable } from '../db.js';

export const administrationGroupTypes=['Billing Group','Service Group','Drug Group'] as const;
export const ledgerMappings=['opInc','ipInc','opDisc','ipDisc'] as const;
export interface AdministrationGroupFields {
  gtype: typeof administrationGroupTypes[number];
  code:string;
  name:string;
  parentId:string|null;
  active:boolean;
  opInc:string|null;
  ipInc:string|null;
  opDisc:string|null;
  ipDisc:string|null;
}

export interface AdministrationGroup extends AdministrationGroupFields {
  id:string;
  revision:number;
}

export interface GroupLedgerOption {
  id:string;
  code:string;
  name:string;
  active:boolean;
  path:string;
  income:boolean;
  discount:boolean;
}

const columns='id,group_type AS gtype,code,name,parent_id AS "parentId",active,revision,'+
  'op_income_id AS "opInc",ip_income_id AS "ipInc",op_discount_id AS "opDisc",ip_discount_id AS "ipDisc"';
const values=(entry:AdministrationGroupFields)=>[
  entry.gtype,entry.code,entry.name,entry.parentId,entry.active,entry.opInc,entry.ipInc,entry.opDisc,entry.ipDisc,
];

export class AdministrationGroupRepository {
  constructor(private readonly db:Queryable) {}

  async workspace(facility:string) {
    const [workspace]=await this.db.query<{groups:AdministrationGroup[];ledgers:GroupLedgerOption[]}>(`
      WITH groups AS (SELECT ${columns} FROM his.administration_groups WHERE facility_id=$1)
      SELECT
        ARRAY(SELECT row_to_json(g) FROM (SELECT * FROM groups ORDER BY code) g) AS groups,
        ARRAY(SELECT row_to_json(l) FROM (
          SELECT * FROM his.administration_group_ledger_options o
          WHERE o.income OR o.discount OR EXISTS (
            SELECT 1 FROM groups g WHERE o.id IN(g."opInc",g."ipInc",g."opDisc",g."ipDisc")
          )
          ORDER BY o.path,lower(o.name),o.code
        ) l) AS ledgers`,[facility]);
    return workspace;
  }

  async find(facility:string,id:string) {
    return (await this.db.query<AdministrationGroup>(
      `SELECT ${columns} FROM his.administration_groups WHERE facility_id=$1 AND id=$2`,[facility,id]))[0];
  }

  async ledgerOptions(ids:string[]) {
    // Keep the selected account path and ledger's active flag stable until the group commits.
    await this.db.query("SELECT pg_advisory_xact_lock(hashtext('lifehis:account-groups'))");
    await this.db.query('SELECT id FROM his.ledgers WHERE id=ANY($1::uuid[]) ORDER BY id FOR SHARE',[ids]);
    return this.db.query<GroupLedgerOption>(
      'SELECT * FROM his.administration_group_ledger_options WHERE id=ANY($1::uuid[])',[ids]);
  }

  async create(facility:string,entry:AdministrationGroupFields) {
    return (await this.db.query<AdministrationGroup>(`
      INSERT INTO his.administration_groups(facility_id,group_type,code,name,parent_id,active,
        op_income_id,ip_income_id,op_discount_id,ip_discount_id)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING ${columns}`,[facility,...values(entry)]))[0];
  }

  async edit(facility:string,id:string,revision:number,entry:AdministrationGroupFields) {
    return (await this.db.query<AdministrationGroup>(`
      UPDATE his.administration_groups SET group_type=$2,code=$3,name=$4,parent_id=$5,active=$6,
        op_income_id=$7,ip_income_id=$8,op_discount_id=$9,ip_discount_id=$10,revision=revision+1
      WHERE facility_id=$1 AND id=$11 AND revision=$12 RETURNING ${columns}`,[facility,...values(entry),id,revision]))[0];
  }
}
