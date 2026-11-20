import pg from 'pg';
import type { PoolClient } from 'pg';
import { DomainError } from '../domain.js';
import type { TenantAccess, TenantConfig, TenantLocation } from './access.js';

export interface DatabaseLease {
  client: PoolClient;
  release: (destroy?: boolean) => void;
}

interface Entry {
  pool: pg.Pool;
  users: number;
  timer?: ReturnType<typeof setTimeout>;
  ended: Promise<void>;
  finish: () => void;
  retiring: boolean;
}

const unavailable=()=>new DomainError(503,'TENANT_DATABASE_UNAVAILABLE','Hospital database temporarily unavailable.');

export class TenantPools {
  readonly #entries=new Map<string,Entry>();
  readonly #maxPools: number;
  readonly #connections: number;
  readonly #idleMs: number;
  #closed=false;

  constructor(private readonly access: TenantAccess, config: TenantConfig) {
    this.#maxPools=config.maxPools??8;
    this.#connections=config.connectionsPerPool??2;
    this.#idleMs=config.idleMs??30000;
    for(const value of [this.#maxPools,this.#connections,this.#idleMs]) {
      if(!Number.isSafeInteger(value) || value<1) throw new Error('Tenant pool limits must be positive integers.');
    }
  }

  stats() {
    const counts={ pools:this.#entries.size, total:0, idle:0, waiting:0 };
    for(const {pool} of this.#entries.values()) {
      counts.total+=pool.totalCount;
      counts.idle+=pool.idleCount;
      counts.waiting+=pool.waitingCount;
    }
    return counts;
  }

  private create(route: Readonly<TenantLocation>): Entry {
    const pool=new pg.Pool({
      connectionString:route.connectionString, max:this.#connections,
      idleTimeoutMillis:this.#idleMs, connectionTimeoutMillis:3000,
      statement_timeout:5000, lock_timeout:3000, idle_in_transaction_session_timeout:6000,
      application_name:'lifehis-saas-pilot',
    });
    // pg removes errored idle clients. Subsequent acquisitions verify replacements.
    pool.on('error',()=>{});
    let finish!:()=>void;
    const ended=new Promise<void>(resolve=>{finish=resolve;});
    const entry={pool,users:0,ended,finish,retiring:false};
    this.#entries.set(route.id,entry);
    return entry;
  }

  async acquire(tenantId: string | undefined): Promise<DatabaseLease> {
    const route=await this.access.customer(tenantId);
    if(this.#closed) throw unavailable();
    let entry=this.#entries.get(route.id);
    if(!entry) {
      if(this.#entries.size>=this.#maxPools) {
        const idle=[...this.#entries].find(([,candidate])=>candidate.users===0);
        if(!idle) throw unavailable();
        this.retire(...idle);
        await idle[1].ended;
        // Another request may have opened a pool while the idle one drained.
        return this.acquire(route.id);
      }
      entry=this.create(route);
    }
    if(entry.retiring) {
      await entry.ended;
      return this.acquire(route.id);
    }
    clearTimeout(entry.timer);
    entry.users++;
    let client: PoolClient | undefined;
    try {
      client=await entry.pool.connect();
      const {rows:[identity]}=await client.query<{
        database:string; principal:string; effective:string; id:string; superuser:boolean;
      }>(`SELECT current_database() AS database, session_user AS principal, current_user AS effective,
        customer_id::text AS id, current_setting('is_superuser')::boolean AS superuser
        FROM public.lifehis_customer_identity WHERE singleton AND ready`);
      if(!identity || identity.id!==route.id || identity.database!==route.database ||
        identity.principal!==route.principal || identity.effective!==route.principal || identity.superuser) {
        throw new DomainError(503,'TENANT_DATABASE_MISMATCH','Hospital database routing check failed.');
      }
      const checked=client;
      let released=false;
      return {client:checked,release:(destroy=false)=>{
        if(released) return;
        released=true;
        try { checked.release(destroy); } finally { this.release(route.id,entry); }
      }};
    } catch(error) {
      try { client?.release(true); } finally { this.release(route.id,entry); }
      if(error instanceof DomainError) throw error;
      throw unavailable();
    }
  }

  private release(id: string, entry: Entry) {
    if(--entry.users>0) return;
    if(this.#closed) return this.retire(id,entry);
    entry.timer=setTimeout(()=>this.retire(id,entry),this.#idleMs);
    entry.timer.unref();
  }

  private retire(id: string, entry: Entry) {
    if(entry.retiring || entry.users>0) return;
    entry.retiring=true;
    clearTimeout(entry.timer);
    // Keep this pool in the budget until its connections are closed.
    void entry.pool.end().finally(()=>{
      this.#entries.delete(id);
      entry.finish();
    });
  }

  async close() {
    this.#closed=true;
    const entries=[...this.#entries];
    for(const [id,entry] of entries) this.retire(id,entry);
    await Promise.all(entries.map(([,entry])=>entry.ended));
  }
}
