import fs from 'node:fs';
import path from 'node:path';
import { pool } from '../db';

/** Minimal forward-only migration runner: applies migrations/*.sql in name order, once each. */
async function main() {
  const dir = [path.resolve(__dirname, '../../migrations'), path.resolve(process.cwd(), 'migrations')].find((d) => fs.existsSync(d));
  if (!dir) throw new Error('migrations folder not found');
  await pool.query(`CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`);
  const done = new Set((await pool.query(`SELECT name FROM schema_migrations`)).rows.map((r) => r.name));
  for (const f of fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
    if (done.has(f)) continue;
    const c = await pool.connect();
    try {
      await c.query('BEGIN');
      await c.query(fs.readFileSync(path.join(dir, f), 'utf8'));
      await c.query(`INSERT INTO schema_migrations (name) VALUES ($1)`, [f]);
      await c.query('COMMIT');
      console.log(`applied ${f}`);
    } catch (e) {
      await c.query('ROLLBACK');
      throw new Error(`migration ${f} failed: ${(e as Error).message}`);
    } finally {
      c.release();
    }
  }
  await pool.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
