import pg from 'pg';
import { DomainError } from '../domain.js';
import type { TenantDirectory, TenantLocation } from '../tenancy/access.js';

export interface CompanyConfig {
  databaseUrl: string;
  tenantPort: number;
}
export interface Operator { id:string; name:string }
export interface HospitalInput {
  code:string; name:string; address:string; siteName:string; location:string;
  contactName:string; contactRole:string; phone:string; adminLogin:string; adminHash:string;
  receptionLogin:string; receptionHash:string;
}
const summary='id,code,name,address,site_name AS "siteName",location,contact_name AS "contactName",contact_role AS "contactRole",phone,status,pending_action AS "pendingAction",failure,created_at AS "createdAt"';

export class CompanyStore implements TenantDirectory {
  readonly pool: pg.Pool;
  constructor(private readonly config:CompanyConfig) {
    this.pool=new pg.Pool({connectionString:config.databaseUrl,max:3,connectionTimeoutMillis:3000,
      statement_timeout:5000,idle_in_transaction_session_timeout:6000,application_name:'lifehis-company-web'});
    this.pool.on('error',()=>{ /* PostgreSQL removes failed idle clients. */ });
  }
  async ready() {
    await this.pool.query('SELECT 1 FROM company.customers LIMIT 0');
  }
  async location(id:string):Promise<TenantLocation | undefined> {
    const {rows:[row]}=await this.pool.query<{database:string;principal:string;secret:string}>([
      'SELECT database_name AS database,runtime_login AS principal,runtime_secret AS secret',
      "FROM company.customers WHERE id=$1 AND status='active'",
    ].join(' '),[id]);
    if(!row) return;
    const url=new URL('postgresql://127.0.0.1');
    url.port=String(this.config.tenantPort);
    url.username=row.principal;
    url.password=row.secret;
    url.pathname='/'+row.database;
    return {id,enabled:true,database:row.database,principal:row.principal,connectionString:url.href};
  }
  async loginCustomer(login:string):Promise<string | undefined> {
    return (await this.pool.query<{id:string}>([
      'SELECT c.id FROM company.memberships m JOIN company.customers c ON c.id=m.customer_id',
      "WHERE m.login=$1 AND c.status='active'",
    ].join(' '),[login])).rows[0]?.id;
  }
  async credential(login:string) {
    return (await this.pool.query<Operator & {passwordHash:string}>(
      'SELECT id,name,password_hash AS "passwordHash" FROM company.operators WHERE login=$1 AND active',[login])).rows[0];
  }
  async operator(hash:string) {
    return (await this.pool.query<Operator>([
      'SELECT o.id,o.name FROM company.sessions s JOIN company.operators o ON o.id=s.operator_id',
      'WHERE s.token_hash=$1 AND s.expires_at>now() AND o.active',
    ].join(' '),[hash])).rows[0];
  }
  async issue(hash:string,operator:string,lifetime:number) {
    await this.pool.query("INSERT INTO company.sessions VALUES ($1,$2,now()+$3*interval '1 second')",[hash,operator,lifetime]);
  }
  async revoke(hash:string) {
    await this.pool.query('DELETE FROM company.sessions WHERE token_hash=$1',[hash]);
  }
  async list() {
    return (await this.pool.query('SELECT '+summary+' FROM company.customers ORDER BY created_at DESC,id LIMIT 250')).rows;
  }
  async customer(id:string) {
    const {rows:[row]}=await this.pool.query('SELECT '+summary+' FROM company.customers WHERE id=$1',[id]);
    if(!row) throw new DomainError(404,'CUSTOMER_NOT_FOUND','Hospital was not found.');
    const {rows:accounts}=await this.pool.query(
      "SELECT kind,login FROM company.memberships WHERE customer_id=$1 AND kind IN ('admin','reception') ORDER BY kind",[id]);
    const {rows:[validation]}=await this.pool.query(
      `SELECT action,occurred_at AS "occurredAt" FROM company.events WHERE customer_id=$1
       AND action IN ('Database validated','Provisioning failed','Activation failed','Hospital activated')
       ORDER BY id DESC LIMIT 1`,[id]);
    return {...row,accounts,validation:validation??null};
  }
  async activity(customerId?:string,before?:string,limit=100) {
    return (await this.pool.query([
      'SELECT e.id,e.customer_id AS "customerId",e.action,e.occurred_at AS "occurredAt",o.name AS operator,c.name AS hospital',
      'FROM company.events e JOIN company.operators o ON o.id=e.operator_id JOIN company.customers c ON c.id=e.customer_id',
      'WHERE ($1::uuid IS NULL OR e.customer_id=$1) AND ($2::bigint IS NULL OR e.id<$2)',
      'ORDER BY e.id DESC LIMIT $3',
    ].join(' '),[customerId??null,before??null,limit])).rows;
  }
  async onboard(input:HospitalInput,operator:string) {
    const client=await this.pool.connect();
    try {
      await client.query('BEGIN');
      const {rows:[customer]}=await client.query<{id:string}>([
        'INSERT INTO company.customers(code,name,address,site_name,location,contact_name,contact_role,phone,requested_by)',
        'VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING '+summary,
      ].join(' '),[input.code,input.name,input.address,input.siteName,input.location,input.contactName,input.contactRole,input.phone,operator]);
      await client.query("INSERT INTO company.memberships VALUES ($1,$2,'admin',$3,$4),($5,$2,'reception','OP Reception',$6)",
        [input.adminLogin,customer.id,input.contactName,input.adminHash,input.receptionLogin,input.receptionHash]);
      await client.query("INSERT INTO company.events(customer_id,operator_id,action) VALUES ($1,$2,'Onboarding requested')",[customer.id,operator]);
      await client.query('COMMIT');
      return customer;
    } catch(error) {
      await client.query('ROLLBACK');
      if((error as {code?:string}).code==='23505') {
        throw new DomainError(409,'DUPLICATE_CUSTOMER','A client with this name, code or staff email already exists.');
      }
      throw error;
    } finally {client.release();}
  }
  async request(id:string,action:'retry'|'activate',operator:string) {
    const client=await this.pool.connect();
    try {
      await client.query('BEGIN');
      const updated=await client.query(
        'UPDATE company.customers SET pending_action=$2,requested_by=$3 WHERE id=$1 AND pending_action IS NULL AND status=$4',
        [id,action,operator,action==='retry'?'failed':'ready']);
      if(updated.rowCount!==1) throw new DomainError(409,'CUSTOMER_STATE_CHANGED','Refresh the list. The client is no longer in the required state.');
      await client.query('INSERT INTO company.events(customer_id,operator_id,action) VALUES ($1,$2,$3)',
        [id,operator,action==='retry'?'Retry requested':'Activation requested']);
      await client.query('COMMIT');
    } catch(error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {client.release();}
  }
}
