import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { CELL_AREA_M2, EMPIRE_LEVELS } from '@empire/shared';
import { one, q } from '../db';
import { bad, notFound, pageQuery, parse, userId, uuid } from '../http';
import { notify } from '../services/notify';
import { ACHIEVEMENTS } from '../services/progress';

const POST_SELECT = `
  SELECT p.id, p.kind, p.body, p.payload, p.created_at, u.id AS user_id, u.username, u.empire_name, u.avatar_url, u.color, u.level,
         (SELECT COUNT(*) FROM post_likes l WHERE l.post_id = p.id)::int AS likes,
         (SELECT COUNT(*) FROM post_comments c WHERE c.post_id = p.id AND c.hidden_at IS NULL)::int AS comments,
         EXISTS (SELECT 1 FROM post_likes l WHERE l.post_id = p.id AND l.user_id = $1) AS liked
    FROM posts p JOIN users u ON u.id = p.user_id`;

export async function socialRoutes(app: FastifyInstance) {
  app.get('/users/search', async (req) => {
    const b = parse(z.object({ q: z.string().min(2).max(24) }), req.query);
    return q(`SELECT id, username, empire_name, avatar_url, color, level FROM users
               WHERE profile_public AND banned_at IS NULL AND (username ILIKE $1 || '%' OR empire_name ILIKE '%' || $1 || '%') LIMIT 20`, [b.q]);
  });

  app.get('/users/:id', async (req) => {
    const { id } = parse(z.object({ id: uuid }), req.params);
    const me = req.user?.id ?? null;
    const u = await one(
      `SELECT u.*, g.name AS group_name, g.logo_url AS group_logo,
              (SELECT COUNT(*) FROM follows WHERE followee_id = u.id)::int AS followers,
              (SELECT COUNT(*) FROM follows WHERE follower_id = u.id)::int AS following,
              EXISTS (SELECT 1 FROM follows WHERE follower_id = $2 AND followee_id = u.id) AS is_following
         FROM users u LEFT JOIN groups g ON g.id = u.group_id WHERE u.id = $1 AND u.banned_at IS NULL`, [id, me]);
    if (!u || (!u.profile_public && me !== id)) throw notFound('Profile not found');
    const ach = await q(`SELECT key, earned_at FROM user_achievements WHERE user_id = $1 ORDER BY earned_at DESC`, [id]);
    const lvl = EMPIRE_LEVELS[u.level - 1];
    return {
      id: u.id, username: u.username, empireName: u.empire_name, avatarUrl: u.avatar_url, bio: u.bio, color: u.color,
      level: u.level, levelTitle: lvl.title, levelBadge: lvl.badge,
      group: u.group_id ? { id: u.group_id, name: u.group_name, logoUrl: u.group_logo } : null,
      followers: u.followers, following: u.following, isFollowing: u.is_following,
      stats: {
        cellsOwned: u.cells_owned, areaM2: Math.round(u.cells_owned * CELL_AREA_M2), totalDistanceM: u.total_distance_m,
        xp: Number(u.xp), contributionPoints: Number(u.contribution_points), streakDays: u.streak_days,
      },
      achievements: ach.map((a) => ({ key: a.key, earnedAt: a.earned_at, ...ACHIEVEMENTS[a.key] })),
    };
  });

  app.post('/users/:id/follow', async (req) => {
    const { id } = parse(z.object({ id: uuid }), req.params);
    const me = userId(req);
    if (id === me) throw bad('You cannot follow yourself');
    const ins = await q(`INSERT INTO follows (follower_id, followee_id) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING 1`, [me, id]);
    if (ins.length) {
      const u = await one(`SELECT username FROM users WHERE id = $1`, [me]);
      await notify(id, 'follow', 'New follower', `${u.username} is now following your empire`, { userId: me });
    }
    return { following: true };
  });

  app.delete('/users/:id/follow', async (req) => {
    const { id } = parse(z.object({ id: uuid }), req.params);
    await q(`DELETE FROM follows WHERE follower_id = $1 AND followee_id = $2`, [userId(req), id]);
    return { following: false };
  });

  /** Feed: your own posts plus people you follow. */
  app.get('/feed', async (req) => {
    const me = userId(req);
    const p = parse(pageQuery, req.query);
    return q(`${POST_SELECT}
       WHERE p.hidden_at IS NULL AND (p.user_id = $1 OR p.user_id IN (SELECT followee_id FROM follows WHERE follower_id = $1))
       ORDER BY p.created_at DESC LIMIT $2 OFFSET $3`, [me, p.limit, p.offset]);
  });

  app.get('/users/:id/posts', async (req) => {
    const { id } = parse(z.object({ id: uuid }), req.params);
    const p = parse(pageQuery, req.query);
    return q(`${POST_SELECT} WHERE p.hidden_at IS NULL AND p.user_id = $2 AND (u.profile_public OR u.id = $1)
       ORDER BY p.created_at DESC LIMIT $3 OFFSET $4`, [req.user?.id ?? null, id, p.limit, p.offset]);
  });

  /** Share something to the feed (e.g. a session summary or a caption). */
  app.post('/posts', { config: { rateLimit: { max: 20, timeWindow: '1 hour' } } }, async (req) => {
    const b = parse(z.object({
      kind: z.enum(['session', 'text', 'expansion']).default('text'),
      body: z.string().trim().min(1).max(500),
      sessionId: uuid.optional(),
    }), req.body);
    const me = userId(req);
    let payload: Record<string, unknown> = {};
    if (b.sessionId) {
      const s = await one(`SELECT id, distance_m, new_cells, activity_type FROM activity_sessions WHERE id = $1 AND user_id = $2 AND status = 'verified'`, [b.sessionId, me]);
      if (!s) throw notFound('Session not found');
      payload = { sessionId: s.id, distanceM: s.distance_m, newCells: s.new_cells, activityType: s.activity_type };
    }
    return one(`INSERT INTO posts (user_id, kind, body, payload) VALUES ($1, $2, $3, $4) RETURNING id, created_at`, [me, b.kind, b.body, payload]);
  });

  app.delete('/posts/:id', async (req) => {
    const { id } = parse(z.object({ id: uuid }), req.params);
    await q(`DELETE FROM posts WHERE id = $1 AND user_id = $2`, [id, userId(req)]);
    return { deleted: true };
  });

  app.post('/posts/:id/like', async (req) => {
    const { id } = parse(z.object({ id: uuid }), req.params);
    const me = userId(req);
    const post = await one(`SELECT user_id FROM posts WHERE id = $1 AND hidden_at IS NULL`, [id]);
    if (!post) throw notFound();
    const ins = await q(`INSERT INTO post_likes (post_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING 1`, [id, me]);
    if (ins.length && post.user_id !== me) {
      const u = await one(`SELECT username FROM users WHERE id = $1`, [me]);
      await notify(post.user_id, 'like', 'New like', `${u.username} liked your post`, { postId: id });
    }
    return { liked: true };
  });

  app.delete('/posts/:id/like', async (req) => {
    const { id } = parse(z.object({ id: uuid }), req.params);
    await q(`DELETE FROM post_likes WHERE post_id = $1 AND user_id = $2`, [id, userId(req)]);
    return { liked: false };
  });

  app.get('/posts/:id/comments', async (req) => {
    const { id } = parse(z.object({ id: uuid }), req.params);
    return q(`SELECT c.id, c.body, c.created_at, u.id AS user_id, u.username, u.avatar_url, u.color
                FROM post_comments c JOIN users u ON u.id = c.user_id
               WHERE c.post_id = $1 AND c.hidden_at IS NULL ORDER BY c.created_at`, [id]);
  });

  app.post('/posts/:id/comments', { config: { rateLimit: { max: 30, timeWindow: '10 minutes' } } }, async (req) => {
    const { id } = parse(z.object({ id: uuid }), req.params);
    const b = parse(z.object({ body: z.string().trim().min(1).max(500) }), req.body);
    const me = userId(req);
    const post = await one(`SELECT user_id FROM posts WHERE id = $1 AND hidden_at IS NULL`, [id]);
    if (!post) throw notFound();
    const c = await one(`INSERT INTO post_comments (post_id, user_id, body) VALUES ($1, $2, $3) RETURNING id, created_at`, [id, me, b.body]);
    if (post.user_id !== me) {
      const u = await one(`SELECT username FROM users WHERE id = $1`, [me]);
      await notify(post.user_id, 'comment', 'New comment', `${u.username}: ${b.body.slice(0, 80)}`, { postId: id });
    }
    return c;
  });

  app.get('/notifications', async (req) => {
    const p = parse(pageQuery, req.query);
    const me = userId(req);
    const rows = await q(`SELECT id, type, title, body, data, read_at, created_at FROM notifications WHERE user_id = $1
                           ORDER BY created_at DESC LIMIT $2 OFFSET $3`, [me, p.limit, p.offset]);
    const unread = await one(`SELECT COUNT(*)::int AS n FROM notifications WHERE user_id = $1 AND read_at IS NULL`, [me]);
    return { unread: unread.n, items: rows };
  });

  app.post('/notifications/read', async (req) => {
    const b = parse(z.object({ ids: z.array(uuid).max(200).optional() }), req.body ?? {});
    await q(`UPDATE notifications SET read_at = now() WHERE user_id = $1 AND read_at IS NULL AND ($2::uuid[] IS NULL OR id = ANY($2))`,
      [userId(req), b.ids ?? null]);
    return { ok: true };
  });
}
