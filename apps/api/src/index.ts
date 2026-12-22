import { buildApp } from './app';
import { assertProductionConfig, config } from './config';
import { pool } from './db';
import { attachRealtime, closeRealtime } from './realtime';
import { startJobs } from './services/jobs';

async function main() {
  assertProductionConfig();
  const app = await buildApp();
  attachRealtime(app.server);
  const stopJobs = config.runJobs ? startJobs(app.log) : () => {};
  await app.listen({ port: config.port, host: '0.0.0.0' });

  const shutdown = async () => {
    stopJobs();
    closeRealtime();
    await app.close();
    await pool.end();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

process.on('unhandledRejection', (e) => console.error('unhandled rejection', e));

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
