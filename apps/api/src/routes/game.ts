import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { CELL_AREA_M2, EMPIRE_LEVELS } from '@empire/shared';
import { Db, one, pool, q, tx } from '../db';
import { bad, conflict, forbidden, notFound, parse, userId, uuid } from '../http';
import { notify } from '../services/notify';
import { periodKey } from '../services/progress';
import { moveCoins } from '../services/wallet';
import { postSystemMessage } from '../services/chat';

const periodInterval = { week: '7 days', month: '30 days' } as const;

/** Live scores for a battle, computed from verified sessions inside the battle window. */
export async function battleScores(b: any, db: Db = pool) {
  const col = b.metric === 'distance_m' ? 'distance_m' : 'new_cells';
  if (b.kind === 'group_vs_group') {
    const rows = await q(
      `SELECT group_id, COALESCE(SUM(${col}), 0)::float AS score FROM activity_sessions
        WHERE group_id = ANY($1) AND status = 'verified' AND ended_at BETWEEN $2 AND $3 GROUP BY group_id`,
      [[b.group_a, b.group_b], b.starts_at, b.ends_at], db);
    const m = new Map(rows.map((r) => [r.group_id, r.score]));
    return [{ groupId: b.group_a, score: m.get(b.group_a) ?? 0 }, { groupId: b.group_b, score: m.get(b.group_b) ?? 0 }];
  }
  const rows = await q(
    `SELECT s.group_id, g.name, g.color, COALESCE(SUM(s.${col}), 0)::float AS score FROM activity_sessions s
       JOIN groups g ON g.id = s.group_id
      WHERE s.city_id = $1 AND s.status = 'verified' AND s.ended_at BETWEEN $2 AND $3
      GROUP BY s.group_id, g.name, g.color ORDER BY score DESC LIMIT 20`,
    [b.city_id, b.starts_at, b.ends_at], db);
  return rows.map((r) => ({ groupId: r.group_id, name: r.name, color: r.color, score: r.score }));
}

export async function gameRoutes(app: FastifyInstance) {
  // ───────────── Battles ─────────────
  app.post('/battles', async (req) => {
    const me = userId(req);
    const b = parse(z.object({
      opponentGroupId: uuid, metric: z.enum(['new_cells', 'distance_m']).default('new_cells'), days: z.number().int().min(1).max(14).default(7),
    }), req.body);
    const mine = await one(`SELECT id, name FROM groups WHERE leader_id = $1`, [me]);
    if (!mine) throw forbidden('Only group leaders can declare battles');
    if (mine.id === b.opponentGroupId) throw bad('A group cannot battle itself');
    const opp = await one(`SELECT id, leader_id, name FROM groups WHERE id = $1`, [b.opponentGroupId]);
    if (!opp) throw notFound('Opponent group not found');
    const open = await one(
      `SELECT 1 FROM battles WHERE status IN ('pending', 'active') AND kind = 'group_vs_group'
          AND ((group_a = $1 AND group_b = $2) OR (group_a = $2 AND group_b = $1))`, [mine.id, opp.id]);
    if (open) throw conflict('These groups already have an open battle');
    const battle = await one(
      `INSERT INTO battles (kind, title, group_a, group_b, metric, starts_at, ends_at, created_by)
       VALUES ('group_vs_group', $1, $2, $3, $4, now(), now() + ($5 || ' days')::interval, $6) RETURNING *`,
      [`${mine.name} vs ${opp.name}`, mine.id, opp.id, b.metric, String(b.days), me]);
    await notify(opp.leader_id, 'battle_challenge', 'Your empire has been challenged!',
      `${mine.name} declared a ${b.days}-day ${b.metric === 'new_cells' ? 'territory' : 'distance'} battle`, { battleId: battle.id });
    return battle;
  });

  app.post('/battles/:id/respond', async (req) => {
    const { id } = parse(z.object({ id: uuid }), req.params);
    const { accept } = parse(z.object({ accept: z.boolean() }), req.body);
    const me = userId(req);
    return tx(async (c) => {
      const b = await one(`SELECT b.*, g.leader_id AS opp_leader FROM battles b JOIN groups g ON g.id = b.group_b WHERE b.id = $1 FOR UPDATE OF b`, [id], c);
      if (!b || b.status !== 'pending') throw notFound('Battle not found');
      if (b.opp_leader !== me) throw forbidden('Only the challenged group leader can respond');
      const days = Math.max(1, Math.round((new Date(b.ends_at).getTime() - new Date(b.starts_at).getTime()) / 86400000));
      const r = accept
        ? await one(`UPDATE battles SET status = 'active', starts_at = now(), ends_at = now() + ($2 || ' days')::interval WHERE id = $1 RETURNING *`, [id, String(days)], c)
        : await one(`UPDATE battles SET status = 'declined' WHERE id = $1 RETURNING *`, [id], c);
      const members = await q(`SELECT user_id FROM group_members WHERE group_id = ANY($1)`, [[b.group_a, b.group_b]], c);
      if (accept) {
        for (const m of members) await notify(m.user_id, 'battle_start', '⚔️ Battle has begun', b.title, { battleId: id }, c);
        for (const gid of [b.group_a, b.group_b]) await postSystemMessage(c, gid, `⚔️ War declared: ${b.title}. March out and claim new land!`, { battleId: id });
      }
      return r;
    });
  });

  app.get('/battles', async (req) => {
    const b = parse(z.object({ status: z.enum(['pending', 'active', 'finished']).optional(), mine: z.enum(['true', 'false']).optional() }), req.query);
    const gid = req.user ? (await one(`SELECT group_id FROM users WHERE id = $1`, [req.user.id]))?.group_id : null;
    const rows = await q(
      `SELECT b.*, ga.name AS group_a_name, ga.color AS group_a_color, gb.name AS group_b_name, gb.color AS group_b_color
         FROM battles b LEFT JOIN groups ga ON ga.id = b.group_a LEFT JOIN groups gb ON gb.id = b.group_b
        WHERE ($1::text IS NULL OR b.status = $1) AND ($2::uuid IS NULL OR b.group_a = $2 OR b.group_b = $2 OR b.kind = 'city_conquest')
        ORDER BY b.ends_at DESC LIMIT 50`,
      [b.status ?? null, b.mine === 'true' ? gid : null]);
    return Promise.all(rows.map(async (r) => ({ ...r, scores: r.status === 'pending' ? [] : await battleScores(r) })));
  });

  app.get('/battles/:id', async (req) => {
    const { id } = parse(z.object({ id: uuid }), req.params);
    const r = await one(`SELECT * FROM battles WHERE id = $1`, [id]);
    if (!r) throw notFound();
    return { ...r, scores: await battleScores(r) };
  });

  // ───────────── Challenges ─────────────
  app.get('/challenges', async (req) => {
    const me = userId(req);
    const u = await one(`SELECT group_id FROM users WHERE id = $1`, [me]);
    const rows = await q(
      `SELECT * FROM challenges WHERE active AND (starts_at IS NULL OR starts_at <= now()) AND (ends_at IS NULL OR ends_at > now())
        ORDER BY CASE period WHEN 'daily' THEN 0 WHEN 'weekly' THEN 1 ELSE 2 END, created_at`);
    return Promise.all(rows.map(async (ch) => {
      const subject = ch.scope === 'group' ? u.group_id : me;
      const p = subject
        ? await one(`SELECT progress, completed_at FROM challenge_progress WHERE challenge_id = $1 AND subject_id = $2 AND period_key = $3`,
            [ch.id, subject, periodKey(ch.period)])
        : null;
      return {
        id: ch.id, title: ch.title, description: ch.description, period: ch.period, scope: ch.scope, metric: ch.metric,
        target: ch.target, rewardXp: ch.reward_xp, rewardCoins: ch.reward_coins, rewardBadge: ch.reward_badge,
        progress: p?.progress ?? 0, completedAt: p?.completed_at ?? null, available: ch.scope === 'user' || !!u.group_id,
      };
    }));
  });

  // ───────────── Leaderboards ─────────────
  app.get('/leaderboards/:board', async (req) => {
    const { board } = parse(z.object({ board: z.enum(['empires', 'groups', 'walkers', 'runners', 'xp', 'visited']) }), req.params);
    const b = parse(z.object({ period: z.enum(['week', 'month', 'all']).default('all'), cityId: z.string().optional(), limit: z.coerce.number().int().min(1).max(100).default(50) }), req.query);
    const city = b.cityId ?? null;
    const since = b.period === 'all' ? null : periodInterval[b.period];
    let rows: any[];

    if (board === 'groups') {
      rows = since
        ? await q(`SELECT g.id, g.name AS title, g.logo_url AS avatar_url, g.color, SUM(s.new_cells)::float AS value
                     FROM activity_sessions s JOIN groups g ON g.id = s.group_id
                    WHERE s.status = 'verified' AND s.ended_at > now() - $1::interval AND ($2::text IS NULL OR g.city_id = $2)
                    GROUP BY g.id ORDER BY value DESC LIMIT $3`, [since, city, b.limit])
        : await q(`SELECT id, name AS title, logo_url AS avatar_url, color, cells_owned::float AS value FROM groups
                    WHERE ($1::text IS NULL OR city_id = $1) ORDER BY cells_owned DESC LIMIT $2`, [city, b.limit]);
      return { board, period: b.period, unit: 'cells', rows: rows.map((r, i) => ({ rank: i + 1, ...r })) };
    }

    const sessionCol: Record<string, string> = { empires: 'new_cells', walkers: 'walk_distance_m', runners: 'run_distance_m', xp: 'xp_earned' };
    const userCol: Record<string, string> = { empires: 'cells_owned', walkers: 'walk_distance_m', runners: 'run_distance_m', xp: 'xp' };
    if (board === 'visited') {
      rows = await q(
        `SELECT u.id, u.empire_name AS title, u.username, u.avatar_url, u.color, u.level, SUM(t.visit_count)::float AS value
           FROM territory_cells t JOIN users u ON u.id = t.owner_user_id
          WHERE ($1::text IS NULL OR t.city_id = $1) AND u.banned_at IS NULL
          GROUP BY u.id HAVING SUM(t.visit_count) > 0 ORDER BY value DESC LIMIT $2`, [city, b.limit]);
    } else if (since) {
      rows = await q(
        `SELECT u.id, u.empire_name AS title, u.username, u.avatar_url, u.color, u.level, SUM(s.${sessionCol[board]})::float AS value
           FROM activity_sessions s JOIN users u ON u.id = s.user_id
          WHERE s.status = 'verified' AND s.ended_at > now() - $1::interval AND ($2::text IS NULL OR u.city_id = $2) AND u.banned_at IS NULL
          GROUP BY u.id HAVING SUM(s.${sessionCol[board]}) > 0 ORDER BY value DESC LIMIT $3`, [since, city, b.limit]);
    } else {
      rows = await q(
        `SELECT id, empire_name AS title, username, avatar_url, color, level, ${userCol[board]}::float AS value FROM users
          WHERE ($1::text IS NULL OR city_id = $1) AND banned_at IS NULL AND ${userCol[board]} > 0
          ORDER BY ${userCol[board]} DESC LIMIT $2`, [city, b.limit]);
    }
    const unit = board === 'empires' ? 'cells' : board === 'xp' ? 'xp' : board === 'visited' ? 'visits' : 'm';
    let myRank: number | null = null;
    if (req.user) {
      const idx = rows.findIndex((r) => r.id === req.user!.id);
      myRank = idx >= 0 ? idx + 1 : null;
    }
    return {
      board, period: b.period, unit, myRank,
      rows: rows.map((r, i) => ({ rank: i + 1, ...r, levelTitle: r.level ? EMPIRE_LEVELS[r.level - 1].title : undefined,
        areaM2: board === 'empires' ? Math.round(r.value * CELL_AREA_M2) : undefined })),
    };
  });

  // ───────────── Shop ─────────────
  app.get('/shop', async (req) => {
    const me = req.user?.id ?? null;
    return q(`SELECT i.*, EXISTS (SELECT 1 FROM user_items u WHERE u.item_key = i.key AND u.user_id = $1) AS owned
                FROM shop_items i ORDER BY price_bronze`, [me]);
  });

  app.post('/shop/:key/buy', async (req) => {
    const { key } = parse(z.object({ key: z.string().max(40) }), req.params);
    const me = userId(req);
    return tx(async (c) => {
      const item = await one(`SELECT * FROM shop_items WHERE key = $1`, [key], c);
      if (!item) throw notFound('Item not found');
      const u = await one(`SELECT level FROM users WHERE id = $1 FOR UPDATE`, [me], c);
      if (u.level < item.min_level) throw bad(`Reach level ${item.min_level} to unlock this`);
      const ins = await q(`INSERT INTO user_items (user_id, item_key) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING item_key`, [me, key], c);
      if (!ins.length) throw conflict('You already own this');
      const bronze = await moveCoins(c, me, 'bronze', -item.price_bronze, 'shop', { type: 'shop_item', id: key });
      return { purchased: key, bronze };
    });
  });

  // ───────────── Reports & complaints ─────────────
  app.post('/reports', { config: { rateLimit: { max: 10, timeWindow: '1 hour' } } }, async (req) => {
    const b = parse(z.object({
      kind: z.enum(['report', 'complaint']).default('report'),
      targetUserId: uuid.optional(), targetGroupId: uuid.optional(), targetPostId: uuid.optional(), targetMessageId: uuid.optional(),
      reason: z.enum(['cheating', 'harassment', 'inappropriate', 'spam', 'unsafe_location', 'privacy', 'bug', 'other']),
      details: z.string().max(2000).optional(),
    }), req.body);
    const r = await one(
      `INSERT INTO reports (kind, reporter_id, target_user_id, target_group_id, target_post_id, target_message_id, reason, details)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
      [b.kind, userId(req), b.targetUserId ?? null, b.targetGroupId ?? null, b.targetPostId ?? null, b.targetMessageId ?? null, b.reason, b.details ?? null]);
    return { id: r.id, received: true };
  });
}
