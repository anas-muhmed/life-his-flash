import type { Queryable } from '../db.js';

export interface AccountFields {
  code: string;
  name: string;
  active: boolean;
  sort?: number|null;
}
export interface AccountGroup extends AccountFields {
  id: string;
  rootKind: 'asset'|'liability'|'income'|'expense'|null;
  parentId: string|null;
  revision: number;
}
export interface LedgerFields extends AccountFields {
  groupId: string;
  typeId: string;
  address: string;
  main?: boolean;
  pan?: string;
  gst?: string;
  bank?: string;
  ifsc?: string;
}
export interface Ledger extends LedgerFields {
  id: string;
  revision: number;
}
export interface AccountType {
  id: string;
  name: string;
}
interface LedgerWorkspace {
  groups: AccountGroup[];
  ledgers: Ledger[];
  types: AccountType[];
}

const groupColumns='id,root_kind AS "rootKind",parent_id AS "parentId",code,name,active,revision,report_order AS sort';
const ledgerColumns='id,group_id AS "groupId",account_type_id AS "typeId",code,name,address,active,revision,report_order AS sort,main_ledger AS main,pan,gstin AS gst,bank_account AS bank,ifsc';

export class AccountsRepository {
  // The connection is already bound to an authorized hospital. This chart is
  // shared in that hospital's database rather than keyed by facility.
  constructor(private readonly db: Queryable) {}

  groups() {
    return this.db.query<AccountGroup>(`SELECT ${groupColumns} FROM his.account_groups ORDER BY code`);
  }

  ledgerCounts() {
    return this.db.query<{groupId:string;count:number}>(`
      SELECT group_id AS "groupId", count(*)::int FROM his.ledgers GROUP BY group_id`);
  }

  async ledgerWorkspace() {
    const [result]=await this.db.query<LedgerWorkspace>(`
      SELECT
        ARRAY(SELECT row_to_json(g) FROM (SELECT ${groupColumns} FROM his.account_groups ORDER BY code) g) AS groups,
        ARRAY(SELECT row_to_json(l) FROM (SELECT ${ledgerColumns} FROM his.ledgers ORDER BY code) l) AS ledgers,
        ARRAY(SELECT row_to_json(t) FROM (SELECT id,name FROM his.account_types ORDER BY lower(name),id) t) AS types`);
    return result;
  }

  async createGroup(fields: AccountFields, parentId: string) {
    return (await this.db.query<AccountGroup>(`
      INSERT INTO his.account_groups(parent_id,code,name,active,report_order) VALUES ($1,$2,$3,$4,$5)
      RETURNING ${groupColumns}`,[parentId,fields.code,fields.name,fields.active,fields.sort]))[0];
  }

  async group(id: string) {
    return (await this.db.query<AccountGroup>(`SELECT ${groupColumns} FROM his.account_groups WHERE id=$1`,[id]))[0];
  }

  async editGroup(id: string, revision: number, fields: AccountFields & {parentId?:string}) {
    return (await this.db.query<AccountGroup>(`
      UPDATE his.account_groups SET code=$3,name=$4,active=$5,parent_id=coalesce($6,parent_id),
        report_order=CASE WHEN $7 THEN $8 ELSE report_order END,revision=revision+1
      WHERE id=$1 AND revision=$2 AND root_kind IS NULL RETURNING ${groupColumns}`,
    [id,revision,fields.code,fields.name,fields.active,fields.parentId,fields.sort!==undefined,fields.sort]))[0];
  }

  async createLedger(fields: LedgerFields) {
    return (await this.db.query<Ledger>(`
      INSERT INTO his.ledgers(group_id,account_type_id,code,name,address,active,report_order,main_ledger,pan,gstin,bank_account,ifsc)
      VALUES ($1,$2,$3,$4,$5,$6,$7,coalesce($8,false),coalesce($9,''),coalesce($10,''),coalesce($11,''),coalesce($12,''))
      RETURNING ${ledgerColumns}`,[fields.groupId,fields.typeId,fields.code,fields.name,fields.address,fields.active,fields.sort,fields.main,fields.pan,fields.gst,fields.bank,fields.ifsc]))[0];
  }

  async editLedger(id: string, revision: number, fields: Omit<LedgerFields,'address'> & {address?:string}) {
    return (await this.db.query<Ledger>(`
      UPDATE his.ledgers SET group_id=$3,account_type_id=$4,code=$5,name=$6,address=coalesce($7,address),active=$8,
        report_order=CASE WHEN $9 THEN $10 ELSE report_order END, main_ledger=coalesce($11,main_ledger),
        pan=coalesce($12,pan),gstin=coalesce($13,gstin),bank_account=coalesce($14,bank_account),ifsc=coalesce($15,ifsc),revision=revision+1
      WHERE id=$1 AND revision=$2 RETURNING ${ledgerColumns}`,
    [id,revision,fields.groupId,fields.typeId,fields.code,fields.name,fields.address,fields.active,fields.sort!==undefined,fields.sort,fields.main,fields.pan,fields.gst,fields.bank,fields.ifsc]))[0];
  }

  async ledgerExists(id: string) {
    return !!(await this.db.query('SELECT id FROM his.ledgers WHERE id=$1',[id]))[0];
  }

  async recordExport(format:'pdf'|'xlsx') {
    await this.db.query('INSERT INTO his.account_exports(format) VALUES ($1)',[format]);
  }

  async createType(name: string) {
    const [inserted]=await this.db.query<AccountType>(`
      INSERT INTO his.account_types(name) VALUES ($1) ON CONFLICT (lower(name)) DO NOTHING RETURNING id,name`,[name]);
    if(inserted) return {item:inserted,created:true};
    // A concurrent insert can win the unique index. The next statement can
    // see its committed row under the application's READ COMMITTED transaction.
    const [existing]=await this.db.query<AccountType>('SELECT id,name FROM his.account_types WHERE lower(name)=lower($1)',[name]);
    return {item:existing,created:false};
  }
}
