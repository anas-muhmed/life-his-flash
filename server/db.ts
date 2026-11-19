import { AsyncLocalStorage } from 'node:async_hooks';
import { performance } from 'node:perf_hooks';
import pg from 'pg';
import type { PoolClient, QueryResultRow } from 'pg';
import type { DatabaseLease, TenantPools } from './tenancy/pools.js';

export interface QueryMetrics {
  calls: number;
  totalMs: number;
  maxMs: number;
  acquireMs: number;
}

export const requestAudit = new AsyncLocalStorage<{ ip: string; request: string; tenantId?: string; actor?: {
  id: string; name: string; facility: string;
} }>();

export const requestQueries = new AsyncLocalStorage<QueryMetrics>();
export const emptyMetrics = (): QueryMetrics => ({ calls: 0, totalMs: 0, maxMs: 0, acquireMs: 0 });

export interface Queryable {
  query<T extends QueryResultRow = QueryResultRow>(sql: string, params?: unknown[]): Promise<T[]>;
}

export class Database implements Queryable {
  readonly pool?: pg.Pool;
  private readonly tenants?: TenantPools;
  constructor(source: string | TenantPools, max = 10) {
    if(typeof source!=='string') {
      this.tenants=source;
      return;
    }
    this.pool = new pg.Pool({
      connectionString:source,
      max,
      connectionTimeoutMillis: 3000,
      statement_timeout: 5000,
      lock_timeout: 3000,
      idle_in_transaction_session_timeout: 6000,
      application_name: 'lifehis-slice-1',
    });
  }

  stats() {
    return this.tenants?.stats()??{total:this.pool!.totalCount,idle:this.pool!.idleCount,waiting:this.pool!.waitingCount};
  }

  async close() {
    if(this.tenants) await this.tenants.close();
    else await this.pool!.end();
  }

  async query<T extends QueryResultRow>(sql: string, params: unknown[] = []) {
    if(this.pool) return this.execute<T>(this.pool, sql, params);
    const {client,release}=await this.acquire();
    try { return await this.execute<T>(client,sql,params); }
    finally { release(); }
  }

  private async acquire(): Promise<DatabaseLease> {
    const started=performance.now();
    try {
      if(this.tenants) return await this.tenants.acquire(requestAudit.getStore()?.tenantId);
      const client=await this.pool!.connect();
      return {client,release:destroy=>client.release(destroy)};
    } finally {
      const metrics=requestQueries.getStore();
      if(metrics) metrics.acquireMs+=performance.now()-started;
    }
  }

  async transaction<T>(operation: (tx: Queryable) => Promise<T>): Promise<T> {
    const {client,release}=await this.acquire();
    const tx: Queryable = { query: (sql, params = []) => this.execute(client, sql, params) };
    let discard = false;
    try {
      await tx.query('BEGIN');
      const context = requestAudit.getStore();
      if (context?.actor) {
        await tx.query("SELECT set_config('his.verified_actor',$1,true)", [
          JSON.stringify({ ...context.actor, ip: context.ip, request: context.request }),
        ]);
      }
      const result = await operation(tx);
      await tx.query('COMMIT');
      return result;
    } catch (error) {
      try {
        await tx.query('ROLLBACK');
      } catch {
        discard = true;
      }
      throw error;
    } finally {
      release(discard);
    }
  }

  private async execute<T extends QueryResultRow>(client: pg.Pool | PoolClient, sql: string, params: unknown[]) {
    const started = performance.now();
    try {
      return (await client.query<T>(sql, params)).rows;
    } finally {
      const ms = performance.now() - started;
      const metrics = requestQueries.getStore();
      if (metrics) {
        metrics.calls += 1;
        metrics.totalMs += ms;
        metrics.maxMs = Math.max(metrics.maxMs, ms);
      }
    }
  }
}
