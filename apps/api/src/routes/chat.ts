import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { one, q } from '../db';
import { forbidden, notFound, parse, userId, uuid } from '../http';
import { emitTo } from '../realtime';
import { loadMessage, serializeMessage } from '../services/chat';
import { notify } from '../services/notify';

async function requireMember(groupId: string, uid: string) {
  const m = await one(`SELECT m.role, g.leader_id, g.name FROM group_members m JOIN groups g ON g.id = m.group_id WHERE m.group_id = $1 AND m.user_id = $2`, [groupId, uid]);
  if (!m) throw forbidden('Only alliance members can use the war council chat');
  return m;
}

export async function chatRoutes(app: FastifyInstance) {
  app.get('/groups/:id/messages', async (req) => {
    const { id } = parse(z.object({ id: uuid }), req.params);
    const b = parse(z.object({ before: z.string().datetime().optional(), limit: z.coerce.number().int().min(1).max(100).default(50) }), req.query);
    await requireMember(id, userId(req));
    const rows = await q(
      `SELECT m.*, u.username, u.empire_name, u.avatar_url, u.color, u.crest
         FROM group_messages m LEFT JOIN users u ON u.id = m.user_id
        WHERE m.group_id = $1 AND ($2::timestamptz IS NULL OR m.created_at < $2)
        ORDER BY m.created_at DESC LIMIT $3`, [id, b.before ?? null, b.limit]);
    return rows.reverse().map(serializeMessage);
  });

  app.post('/groups/:id/messages', { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, async (req) => {
    const { id } = parse(z.object({ id: uuid }), req.params);
    const b = parse(z.object({
      body: z.string().trim().min(1).max(1000),
      /** A rally point: a public place and time for an alliance expedition. */
      rally: z.object({
        lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180),
        label: z.string().trim().min(2).max(80), meetAt: z.string().datetime().optional(),
      }).optional(),
    }), req.body);
    const me = userId(req);
    const member = await requireMember(id, me);
    const m = await one(
      `INSERT INTO group_messages (group_id, user_id, kind, body, payload) VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [id, me, b.rally ? 'rally' : 'text', b.body, b.rally ?? {}]);
    await q(`UPDATE group_members SET last_read_at = now() WHERE group_id = $1 AND user_id = $2`, [id, me]);
    const msg = serializeMessage(await loadMessage(m.id));
    emitTo(`group:${id}`, 'chat:message', msg);
    if (b.rally) {
      const others = await q(`SELECT user_id FROM group_members WHERE group_id = $1 AND user_id <> $2`, [id, me]);
      for (const o of others) {
        await notify(o.user_id, 'rally', `⚑ Rally called in ${member.name}`, `${msg.user?.username}: ${b.rally.label}`, { groupId: id, messageId: m.id });
      }
    }
    return msg;
  });

  app.delete('/groups/:id/messages/:mid', async (req) => {
    const { id, mid } = parse(z.object({ id: uuid, mid: uuid }), req.params);
    const me = userId(req);
    const member = await requireMember(id, me);
    const msg = await one(`SELECT user_id FROM group_messages WHERE id = $1 AND group_id = $2`, [mid, id]);
    if (!msg) throw notFound();
    if (msg.user_id !== me && member.leader_id !== me) throw forbidden('Only the author or the alliance leader can remove this');
    await q(`UPDATE group_messages SET hidden_at = now() WHERE id = $1`, [mid]);
    emitTo(`group:${id}`, 'chat:deleted', { groupId: id, id: mid });
    return { removed: true };
  });

  app.post('/groups/:id/messages/read', async (req) => {
    const { id } = parse(z.object({ id: uuid }), req.params);
    await q(`UPDATE group_members SET last_read_at = now() WHERE group_id = $1 AND user_id = $2`, [id, userId(req)]);
    return { ok: true };
  });

  app.get('/me/chat-unread', async (req) => {
    const r = await one(
      `SELECT COUNT(*)::int AS n FROM group_messages gm JOIN group_members m ON m.group_id = gm.group_id
        WHERE m.user_id = $1 AND gm.created_at > m.last_read_at AND (gm.user_id IS NULL OR gm.user_id <> $1) AND gm.hidden_at IS NULL`,
      [userId(req)]);
    return { unread: r?.n ?? 0 };
  });
}
