import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import Fastify from 'fastify';
import fs from 'node:fs';
import path from 'node:path';
import { registerAuth } from './auth';
import { config } from './config';
import { pool } from './db';
import { errorHandler } from './http';
import { adminRoutes } from './routes/admin';
import { authRoutes } from './routes/auth';
import { gameRoutes } from './routes/game';
import { groupRoutes } from './routes/groups';
import { meRoutes } from './routes/me';
import { sessionRoutes } from './routes/sessions';
import { socialRoutes } from './routes/social';
import { territoryRoutes } from './routes/territory';
import { treasuryRoutes } from './routes/treasury';
import { chatRoutes } from './routes/chat';
import { rankingRoutes } from './routes/rankings';
import { adminEconomyRoutes } from './routes/adminEconomy';

export async function buildApp(opts: { logger?: boolean } = {}) {
  const app = Fastify({ logger: opts.logger ?? true, bodyLimit: 2 * 1024 * 1024, trustProxy: true });
  app.setErrorHandler(errorHandler);
  await app.register(helmet, { contentSecurityPolicy: false, crossOriginResourcePolicy: { policy: 'cross-origin' } });
  await app.register(cors, {
    // No allow-list configured = allow any origin (development). In production set CORS_ORIGINS to the admin site.
    origin: config.corsOrigins.length ? config.corsOrigins : true,
  });
  await app.register(rateLimit, { max: 300, timeWindow: '1 minute', keyGenerator: (req) => req.user?.id ?? req.ip });
  await app.register(multipart);
  const uploads = path.resolve(config.uploadDir);
  fs.mkdirSync(uploads, { recursive: true });
  await app.register(fastifyStatic, { root: uploads, prefix: '/uploads/', decorateReply: false });
  registerAuth(app);

  app.get('/health', { config: { rateLimit: false } }, async () => {
    await pool.query('SELECT 1');
    return { ok: true, version: process.env.RENDER_GIT_COMMIT?.slice(0, 7) ?? 'dev' };
  });

  await app.register(authRoutes);
  await app.register(meRoutes);
  await app.register(sessionRoutes);
  await app.register(territoryRoutes);
  await app.register(groupRoutes);
  await app.register(gameRoutes);
  await app.register(socialRoutes);
  await app.register(treasuryRoutes);
  await app.register(chatRoutes);
  await app.register(rankingRoutes);
  await app.register(adminRoutes);
  await app.register(adminEconomyRoutes);
  return app;
}
