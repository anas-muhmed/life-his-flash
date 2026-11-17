import { AsyncLocalStorage } from 'node:async_hooks';
import { performance } from 'node:perf_hooks';
import pg from 'pg';
import type { PoolClient, QueryResultRow } from 'pg';

export interface QueryMetrics {
  calls: number;
  totalMs: number;
  maxMs: number;
  acquireMs: number;
}

export const requestAudit = new AsyncLocalStorage<{ ip: string; request: string; actor?: {
  id: string; name: string; facility: string;
} }>();

export const requestQueries = new AsyncLocalStorage<QueryMetrics>();
export const emptyMetrics = (): QueryMetrics => ({ calls: 0, totalMs: 0, maxMs: 0, acquireMs: 0 });

export interface Queryable {
  query<T extends QueryResultRow = QueryResultRow>(sql: string, params?: unknown[]): Promise<T[]>;
}

export class Database implements Queryable {
  readonly pool: pg.Pool;
  constructor(connectionString: string, max = 10) {
    this.pool = new pg.Pool({
      connectionString,
      max,
      connectionTimeoutMillis: 3000,
      statement_timeout: 5000,
      lock_timeout: 3000,
      idle_in_transaction_session_timeout: 6000,
      application_name: 'lifehis-slice-1',
    });
  }

  query<T extends QueryResultRow>(sql: string, params: unknown[] = []) {
    return this.execute<T>(this.pool, sql, params);
  }

  async transaction<T>(operation: (tx: Queryable) => Promise<T>): Promise<T> {
    const started = performance.now();
    const client = await this.pool.connect();
    const metrics = requestQueries.getStore();
    if (metrics) metrics.acquireMs += performance.now() - started;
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
      client.release(discard);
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
