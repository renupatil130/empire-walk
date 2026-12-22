import { Pool, PoolClient, QueryResultRow } from 'pg';
import { config } from './config';

export const pool = new Pool({
  connectionString: config.databaseUrl,
  max: config.dbPoolMax,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 10_000,
});
// A dropped idle connection (e.g. a serverless Postgres scaling down) must not crash the process.
pool.on('error', (e) => console.error('postgres pool error', e.message));

export type Db = Pick<PoolClient, 'query'>;

export async function q<T extends QueryResultRow = any>(sql: string, params: unknown[] = [], db: Db = pool) {
  const r = await db.query<T>(sql, params as any[]);
  return r.rows;
}

export async function one<T extends QueryResultRow = any>(sql: string, params: unknown[] = [], db: Db = pool) {
  const rows = await q<T>(sql, params, db);
  return rows[0] as T | undefined;
}

export async function tx<T>(fn: (c: PoolClient) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const out = await fn(c);
    await c.query('COMMIT');
    return out;
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
}
