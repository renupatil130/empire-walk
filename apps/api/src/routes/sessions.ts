import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { one, q } from '../db';
import { bad, pageQuery, parse, userId, uuid } from '../http';
import { appendPoints, finishSession, getSession } from '../services/sessions';

const point = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  t: z.number().int().positive(),
  acc: z.number().min(0).max(10_000).optional(),
  alt: z.number().optional(),
  spd: z.number().optional(),
  mocked: z.boolean().optional(),
});

export async function sessionRoutes(app: FastifyInstance) {
  app.post('/sessions', async (req) => {
    const id = userId(req);
    const b = parse(z.object({ source: z.enum(['manual', 'auto']).default('manual') }), req.body ?? {});
    const consent = await one(`SELECT location_consent_at FROM users WHERE id = $1`, [id]);
    if (!consent?.location_consent_at) throw bad('Location consent is required before tracking');
    // Close any session the app forgot to finish (e.g. it was killed) older than 6 h.
    await q(`UPDATE activity_sessions SET status = 'rejected', ended_at = now(), flags = '{ABANDONED}'
              WHERE user_id = $1 AND status = 'active' AND started_at < now() - interval '6 hours'`, [id]);
    const active = await one(`SELECT id FROM activity_sessions WHERE user_id = $1 AND status = 'active'`, [id]);
    if (active) return { id: active.id, resumed: true };
    const s = await one(`INSERT INTO activity_sessions (user_id, source) VALUES ($1, $2) RETURNING id`, [id, b.source]);
    return { id: s.id, resumed: false };
  });

  app.post('/sessions/:id/points', { config: { rateLimit: { max: 120, timeWindow: '1 minute' } } }, async (req) => {
    const { id } = parse(z.object({ id: uuid }), req.params);
    const b = parse(z.object({ points: z.array(point).max(2000), steps: z.number().int().min(0).optional() }), req.body);
    return appendPoints(id, userId(req), b.points, b.steps);
  });

  app.post('/sessions/:id/finish', async (req) => {
    const { id } = parse(z.object({ id: uuid }), req.params);
    const b = parse(z.object({ steps: z.number().int().min(0).optional(), stepsUnavailable: z.boolean().optional() }), req.body ?? {});
    return finishSession(id, userId(req), b);
  });

  app.delete('/sessions/:id', async (req) => {
    const { id } = parse(z.object({ id: uuid }), req.params);
    await q(`DELETE FROM activity_sessions WHERE id = $1 AND user_id = $2 AND status = 'active'`, [id, userId(req)]);
    return { discarded: true };
  });

  app.get('/sessions', async (req) => {
    const p = parse(pageQuery, req.query);
    const rows = await q(
      `SELECT id FROM activity_sessions WHERE user_id = $1 AND status <> 'active' ORDER BY started_at DESC LIMIT $2 OFFSET $3`,
      [userId(req), p.limit, p.offset]);
    return Promise.all(rows.map((r) => getSession(r.id, userId(req))));
  });

  app.get('/sessions/active', async (req) => {
    const s = await one(`SELECT id, started_at FROM activity_sessions WHERE user_id = $1 AND status = 'active'`, [userId(req)]);
    return s ?? null;
  });

  app.get('/sessions/:id', async (req) => {
    const { id } = parse(z.object({ id: uuid }), req.params);
    return getSession(id, userId(req));
  });
}
