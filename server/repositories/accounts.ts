import type { Queryable } from '../db.js';

export interface AccountFields {
  code: string;
  name: string;
  active: boolean;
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

const groupColumns='id,root_kind AS "rootKind",parent_id AS "parentId",code,name,active,revision';
const ledgerColumns='id,group_id AS "groupId",account_type_id AS "typeId",code,name,address,active,revision';

export class AccountsRepository {
  // The connection is already bound to an authorized hospital. This chart is
  // shared in that hospital's database rather than keyed by facility.
  constructor(private readonly db: Queryable) {}

  groups() {
    return this.db.query<AccountGroup>(`SELECT ${groupColumns} FROM his.account_groups ORDER BY code`);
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
      INSERT INTO his.account_groups(parent_id,code,name,active) VALUES ($1,$2,$3,$4)
      RETURNING ${groupColumns}`,[parentId,fields.code,fields.name,fields.active]))[0];
  }

  async group(id: string) {
    return (await this.db.query<AccountGroup>(`SELECT ${groupColumns} FROM his.account_groups WHERE id=$1`,[id]))[0];
  }

  async editGroup(id: string, revision: number, fields: AccountFields) {
    return (await this.db.query<AccountGroup>(`
      UPDATE his.account_groups SET code=$3,name=$4,active=$5,revision=revision+1
      WHERE id=$1 AND revision=$2 AND root_kind IS NULL RETURNING ${groupColumns}`,
    [id,revision,fields.code,fields.name,fields.active]))[0];
  }

  async createLedger(fields: LedgerFields) {
    return (await this.db.query<Ledger>(`
      INSERT INTO his.ledgers(group_id,account_type_id,code,name,address,active) VALUES ($1,$2,$3,$4,$5,$6)
      RETURNING ${ledgerColumns}`,[fields.groupId,fields.typeId,fields.code,fields.name,fields.address,fields.active]))[0];
  }

  async editLedger(id: string, revision: number, fields: Omit<LedgerFields,'address'> & {address?:string}) {
    return (await this.db.query<Ledger>(`
      UPDATE his.ledgers SET group_id=$3,account_type_id=$4,code=$5,name=$6,address=coalesce($7,address),active=$8,revision=revision+1
      WHERE id=$1 AND revision=$2 RETURNING ${ledgerColumns}`,
    [id,revision,fields.groupId,fields.typeId,fields.code,fields.name,fields.address,fields.active]))[0];
  }

  async ledgerExists(id: string) {
    return !!(await this.db.query('SELECT id FROM his.ledgers WHERE id=$1',[id]))[0];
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
