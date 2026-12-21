import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { requireAdmin } from '../auth';
import { one, q, tx } from '../db';
import { bad, notFound, pageQuery, parse, uuid } from '../http';
import { notify } from '../services/notify';
import { invalidateRules } from '../services/rules';
import { grantSessionRewards } from '../services/sessions';
import { decrementOwners } from '../services/territory';
import { voidClaimsForSession } from '../services/coins';

async function audit(adminId: string, action: string, target: string | null, details: unknown = {}) {
  await q(`INSERT INTO audit_log (admin_id, action, target, details) VALUES ($1, $2, $3, $4)`, [adminId, action, target, details]);
}

const geojsonPolygon = z.object({
  type: z.enum(['Polygon', 'MultiPolygon']),
  coordinates: z.array(z.any()).min(1),
});

export async function adminRoutes(app: FastifyInstance) {
  app.addHook('preHandler', async (req: FastifyRequest) => {
    requireAdmin(req);
  });

  app.get('/admin/overview', async () => {
    return one(`SELECT
      (SELECT COUNT(*) FROM users)::int AS users,
      (SELECT COUNT(*) FROM users WHERE created_at > now() - interval '7 days')::int AS new_users_7d,
      (SELECT COUNT(DISTINCT user_id) FROM activity_sessions WHERE ended_at > now() - interval '1 day')::int AS dau,
      (SELECT COUNT(DISTINCT user_id) FROM activity_sessions WHERE ended_at > now() - interval '30 days')::int AS mau,
      (SELECT COUNT(*) FROM groups)::int AS groups,
      (SELECT COUNT(*) FROM territory_cells)::int AS cells_claimed,
      (SELECT COALESCE(SUM(distance_m), 0)::float FROM activity_sessions WHERE status = 'verified') AS total_distance_m,
      (SELECT COUNT(*) FROM activity_sessions WHERE status = 'flagged' AND reviewed_at IS NULL)::int AS pending_reviews,
      (SELECT COUNT(*) FROM activity_sessions WHERE status = 'rejected' AND ended_at > now() - interval '7 days')::int AS rejected_7d,
      (SELECT COUNT(*) FROM reports WHERE status IN ('open', 'in_review'))::int AS open_reports,
      (SELECT COUNT(*) FROM users WHERE banned_at IS NOT NULL)::int AS banned`);
  });

  app.get('/admin/analytics', async (req) => {
    const { days } = parse(z.object({ days: z.coerce.number().int().min(7).max(365).default(30) }), req.query);
    return q(
      `SELECT to_char(d, 'YYYY-MM-DD') AS day,
              (SELECT COUNT(DISTINCT user_id) FROM activity_sessions s WHERE s.ended_at::date = d::date)::int AS active_users,
              (SELECT COUNT(*) FROM activity_sessions s WHERE s.ended_at::date = d::date AND s.status = 'verified')::int AS sessions,
              (SELECT COALESCE(SUM(distance_m), 0) FROM activity_sessions s WHERE s.ended_at::date = d::date AND s.status = 'verified')::float AS distance_m,
              (SELECT COALESCE(SUM(new_cells), 0) FROM activity_sessions s WHERE s.ended_at::date = d::date)::int AS new_cells,
              (SELECT COUNT(*) FROM users u WHERE u.created_at::date = d::date)::int AS signups,
              (SELECT COUNT(*) FROM activity_sessions s WHERE s.ended_at::date = d::date AND s.status IN ('flagged', 'rejected'))::int AS suspicious
         FROM generate_series(current_date - ($1::int - 1), current_date, interval '1 day') d ORDER BY d`, [days]);
  });

  app.get('/admin/cities/stats', async () =>
    q(`SELECT c.id, c.name, c.country,
              (SELECT COUNT(*) FROM users u WHERE u.city_id = c.id)::int AS users,
              (SELECT COUNT(*) FROM territory_cells t WHERE t.city_id = c.id)::int AS cells,
              (SELECT COUNT(*) FROM groups g WHERE g.city_id = c.id)::int AS groups,
              (SELECT COALESCE(SUM(distance_m), 0) FROM activity_sessions s WHERE s.city_id = c.id AND s.status = 'verified' AND s.ended_at > now() - interval '30 days')::float AS distance_30d_m
         FROM cities c ORDER BY users DESC`));

  // ───── Users ─────
  app.get('/admin/users', async (req) => {
    const b = parse(pageQuery.extend({ q: z.string().max(60).optional(), banned: z.enum(['true', 'false']).optional() }), req.query);
    return q(
      `SELECT u.id, u.username, u.empire_name, u.email, u.phone, u.role, u.level, u.cells_owned, u.total_distance_m, u.city_id,
              u.banned_at, u.ban_reason, u.created_at,
              (SELECT COUNT(*) FROM activity_sessions s WHERE s.user_id = u.id AND s.status IN ('flagged', 'rejected'))::int AS suspicious_sessions,
              (SELECT COUNT(*) FROM reports r WHERE r.target_user_id = u.id)::int AS reports
         FROM users u
        WHERE ($1::text IS NULL OR u.username ILIKE '%' || $1 || '%' OR u.email ILIKE '%' || $1 || '%' OR u.phone LIKE '%' || $1 || '%')
          AND ($2::boolean IS NULL OR (u.banned_at IS NOT NULL) = $2)
        ORDER BY u.created_at DESC LIMIT $3 OFFSET $4`,
      [b.q ?? null, b.banned == null ? null : b.banned === 'true', b.limit, b.offset]);
  });

  app.patch('/admin/users/:id', async (req) => {
    const admin = requireAdmin(req);
    const { id } = parse(z.object({ id: uuid }), req.params);
    const b = parse(z.object({
      ban: z.boolean().optional(), banReason: z.string().max(300).optional(), role: z.enum(['user', 'admin']).optional(),
      /** Remove all territory (e.g. after confirmed cheating). */
      wipeTerritory: z.boolean().optional(),
    }), req.body);
    if (id === admin && (b.ban || b.role === 'user')) throw bad('You cannot ban or demote yourself');
    await tx(async (c) => {
      if (b.ban !== undefined) {
        await q(`UPDATE users SET banned_at = ${b.ban ? 'now()' : 'NULL'}, ban_reason = $2 WHERE id = $1`, [id, b.ban ? b.banReason ?? null : null], c);
        if (b.ban) await q(`UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL`, [id], c);
      }
      if (b.role) await q(`UPDATE users SET role = $2 WHERE id = $1`, [id, b.role], c);
      if (b.wipeTerritory) {
        const rows = await q(`DELETE FROM territory_cells WHERE owner_user_id = $1 RETURNING owner_user_id, owner_group_id`, [id], c);
        await decrementOwners(c, rows);
      }
    });
    await audit(admin, 'user.update', id, b);
    return { ok: true };
  });

  // ───── Groups ─────
  app.get('/admin/groups', async (req) => {
    const b = parse(pageQuery.extend({ q: z.string().max(60).optional() }), req.query);
    return q(`SELECT g.*, u.username AS leader, (SELECT COUNT(*) FROM group_members m WHERE m.group_id = g.id)::int AS members
                FROM groups g JOIN users u ON u.id = g.leader_id
               WHERE ($1::text IS NULL OR g.name ILIKE '%' || $1 || '%') ORDER BY g.created_at DESC LIMIT $2 OFFSET $3`,
      [b.q ?? null, b.limit, b.offset]);
  });

  app.delete('/admin/groups/:id', async (req) => {
    const admin = requireAdmin(req);
    const { id } = parse(z.object({ id: uuid }), req.params);
    await tx(async (c) => {
      await q(`UPDATE users SET group_id = NULL WHERE group_id = $1`, [id], c);
      await q(`DELETE FROM groups WHERE id = $1`, [id], c);
    });
    await audit(admin, 'group.delete', id);
    return { deleted: true };
  });

  // ───── Suspicious GPS activity ─────
  app.get('/admin/sessions/suspicious', async (req) => {
    const b = parse(pageQuery.extend({ status: z.enum(['flagged', 'rejected', 'all']).default('flagged') }), req.query);
    return q(
      `SELECT s.id, s.user_id, u.username, s.status, s.activity_type, s.started_at, s.ended_at, s.distance_m, s.discarded_m,
              s.steps, s.avg_speed_mps, s.fraud_score, s.flags, s.reviewed_at, s.review_note,
              CASE WHEN s.route IS NULL THEN NULL ELSE ST_AsGeoJSON(s.route)::json END AS route
         FROM activity_sessions s JOIN users u ON u.id = s.user_id
        WHERE (($1 = 'all' AND s.status IN ('flagged', 'rejected')) OR s.status = $1)
          AND ($1 <> 'flagged' OR s.reviewed_at IS NULL)
        ORDER BY s.fraud_score DESC, s.ended_at DESC LIMIT $2 OFFSET $3`, [b.status, b.limit, b.offset]);
  });

  app.get('/admin/sessions/:id/points', async (req) => {
    const { id } = parse(z.object({ id: uuid }), req.params);
    return q(`SELECT seq, t, lat, lng, acc, spd, mocked FROM session_points WHERE session_id = $1 ORDER BY seq`, [id]);
  });

  app.post('/admin/sessions/:id/review', async (req) => {
    const admin = requireAdmin(req);
    const { id } = parse(z.object({ id: uuid }), req.params);
    const b = parse(z.object({ decision: z.enum(['approve', 'reject']), note: z.string().max(500).optional() }), req.body);
    await tx(async (c) => {
      const s = await one(`SELECT * FROM activity_sessions WHERE id = $1 FOR UPDATE`, [id], c);
      if (!s) throw notFound();
      if (!['flagged', 'rejected'].includes(s.status)) throw bad('Only flagged or rejected sessions can be reviewed');
      await q(`UPDATE activity_sessions SET reviewed_by = $2, reviewed_at = now(), review_note = $3 WHERE id = $1`, [id, admin, b.note ?? null], c);
      if (b.decision === 'approve') {
        if (s.status === 'rejected') {
          // Fitness was never credited for rejected sessions; credit it now.
          await q(`UPDATE users SET total_distance_m = total_distance_m + $2, walk_distance_m = walk_distance_m + $3,
                     run_distance_m = run_distance_m + $4, total_steps = total_steps + $5, active_time_s = active_time_s + $6 WHERE id = $1`,
            [s.user_id, s.distance_m, s.walk_distance_m, s.run_distance_m, s.steps, s.moving_time_s], c);
        }
        await grantSessionRewards(c, id);
        await notify(s.user_id, 'session_approved', 'Activity approved', 'Your activity passed review and your empire has been updated.', { sessionId: id }, c);
      } else {
        if (s.status === 'flagged') {
          // Undo the fitness credit given at finish time.
          await q(`UPDATE users SET total_distance_m = GREATEST(0, total_distance_m - $2), walk_distance_m = GREATEST(0, walk_distance_m - $3),
                     run_distance_m = GREATEST(0, run_distance_m - $4), total_steps = GREATEST(0, total_steps - $5),
                     calories_kcal = GREATEST(0, calories_kcal - $6), active_time_s = GREATEST(0, active_time_s - $7) WHERE id = $1`,
            [s.user_id, s.distance_m, s.walk_distance_m, s.run_distance_m, s.steps, s.calories, s.moving_time_s], c);
        }
        await q(`UPDATE activity_sessions SET status = 'rejected' WHERE id = $1`, [id], c);
        await voidClaimsForSession(c, id);
        await notify(s.user_id, 'session_rejected', 'Activity not counted', b.note ?? 'This activity did not pass review.', { sessionId: id }, c);
      }
    });
    await audit(admin, `session.${b.decision}`, id, { note: b.note });
    return { ok: true };
  });

  /** Players with repeated suspicious sessions. */
  app.get('/admin/suspects', async () =>
    q(`SELECT u.id, u.username, u.banned_at, COUNT(*)::int AS suspicious, MAX(s.fraud_score)::int AS max_score,
              array_agg(DISTINCT f) AS flags
         FROM activity_sessions s JOIN users u ON u.id = s.user_id, unnest(s.flags) f
        WHERE s.status IN ('flagged', 'rejected') AND s.ended_at > now() - interval '30 days'
        GROUP BY u.id HAVING COUNT(*) >= 2 ORDER BY suspicious DESC LIMIT 100`));

  // ───── Reports & complaints ─────
  app.get('/admin/reports', async (req) => {
    const b = parse(pageQuery.extend({ status: z.enum(['open', 'in_review', 'resolved', 'dismissed']).optional(), kind: z.enum(['report', 'complaint']).optional() }), req.query);
    return q(
      `SELECT r.*, ru.username AS reporter, tu.username AS target_username, g.name AS target_group_name, p.body AS target_post_body
         FROM reports r LEFT JOIN users ru ON ru.id = r.reporter_id LEFT JOIN users tu ON tu.id = r.target_user_id
         LEFT JOIN groups g ON g.id = r.target_group_id LEFT JOIN posts p ON p.id = r.target_post_id
        WHERE ($1::text IS NULL OR r.status = $1) AND ($2::text IS NULL OR r.kind = $2)
        ORDER BY r.created_at DESC LIMIT $3 OFFSET $4`, [b.status ?? null, b.kind ?? null, b.limit, b.offset]);
  });

  app.patch('/admin/reports/:id', async (req) => {
    const admin = requireAdmin(req);
    const { id } = parse(z.object({ id: uuid }), req.params);
    const b = parse(z.object({ status: z.enum(['open', 'in_review', 'resolved', 'dismissed']), resolution: z.string().max(1000).optional(), hidePost: z.boolean().optional() }), req.body);
    const r = await one(`UPDATE reports SET status = $2, resolution = COALESCE($3, resolution), resolved_by = $4, updated_at = now() WHERE id = $1 RETURNING *`,
      [id, b.status, b.resolution ?? null, admin]);
    if (!r) throw notFound();
    if (b.hidePost && r.target_post_id) await q(`UPDATE posts SET hidden_at = now() WHERE id = $1`, [r.target_post_id]);
    if (r.reporter_id && (b.status === 'resolved' || b.status === 'dismissed')) {
      await notify(r.reporter_id, 'report_update', r.kind === 'complaint' ? 'Your complaint was handled' : 'Thanks for your report',
        b.resolution ?? `Status: ${b.status}`, { reportId: id });
    }
    await audit(admin, 'report.update', id, b);
    return r;
  });

  // ───── Challenges ─────
  const challengeBody = z.object({
    title: z.string().min(3).max(80), description: z.string().min(3).max(300),
    period: z.enum(['daily', 'weekly', 'special']), scope: z.enum(['user', 'group']).default('user'),
    metric: z.enum(['distance_m', 'new_cells', 'foreign_cells_visited', 'sessions', 'streak_days', 'group_distance_m', 'landmarks']),
    target: z.number().positive(), rewardXp: z.number().int().min(0).default(0), rewardCoins: z.number().int().min(0).default(0),
    rewardBadge: z.string().max(40).nullable().optional(), startsAt: z.string().datetime().nullable().optional(),
    endsAt: z.string().datetime().nullable().optional(), active: z.boolean().default(true),
  });

  app.get('/admin/challenges', async () => q(`SELECT * FROM challenges ORDER BY created_at DESC`));

  app.post('/admin/challenges', async (req) => {
    const admin = requireAdmin(req);
    const b = parse(challengeBody, req.body);
    const r = await one(
      `INSERT INTO challenges (title, description, period, scope, metric, target, reward_xp, reward_coins, reward_badge, starts_at, ends_at, active)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,
      [b.title, b.description, b.period, b.scope, b.metric, b.target, b.rewardXp, b.rewardCoins, b.rewardBadge ?? null, b.startsAt ?? null, b.endsAt ?? null, b.active]);
    await audit(admin, 'challenge.create', r.id, b);
    return r;
  });

  app.put('/admin/challenges/:id', async (req) => {
    const admin = requireAdmin(req);
    const { id } = parse(z.object({ id: uuid }), req.params);
    const b = parse(challengeBody, req.body);
    const r = await one(
      `UPDATE challenges SET title=$2, description=$3, period=$4, scope=$5, metric=$6, target=$7, reward_xp=$8, reward_coins=$9,
              reward_badge=$10, starts_at=$11, ends_at=$12, active=$13 WHERE id = $1 RETURNING *`,
      [id, b.title, b.description, b.period, b.scope, b.metric, b.target, b.rewardXp, b.rewardCoins, b.rewardBadge ?? null, b.startsAt ?? null, b.endsAt ?? null, b.active]);
    if (!r) throw notFound();
    await audit(admin, 'challenge.update', id, b);
    return r;
  });

  app.delete('/admin/challenges/:id', async (req) => {
    const admin = requireAdmin(req);
    const { id } = parse(z.object({ id: uuid }), req.params);
    await q(`DELETE FROM challenges WHERE id = $1`, [id]);
    await audit(admin, 'challenge.delete', id);
    return { deleted: true };
  });

  // ───── City battles ─────
  app.post('/admin/battles', async (req) => {
    const admin = requireAdmin(req);
    const b = parse(z.object({
      title: z.string().min(3).max(80), cityId: z.string(), metric: z.enum(['new_cells', 'distance_m']).default('new_cells'),
      startsAt: z.string().datetime(), endsAt: z.string().datetime(), rewardXp: z.number().int().min(0).default(2000),
    }), req.body);
    if (new Date(b.endsAt) <= new Date(b.startsAt)) throw bad('End must be after start');
    const r = await one(
      `INSERT INTO battles (kind, title, city_id, metric, status, starts_at, ends_at, reward_xp, created_by)
       VALUES ('city_conquest', $1, $2, $3, CASE WHEN $4::timestamptz <= now() THEN 'active' ELSE 'pending' END, $4, $5, $6, $7) RETURNING *`,
      [b.title, b.cityId, b.metric, b.startsAt, b.endsAt, b.rewardXp, admin]);
    await audit(admin, 'battle.create', r.id, b);
    return r;
  });

  // ───── Territory rules, restricted zones, landmarks ─────
  app.get('/admin/rules', async () => q(`SELECT * FROM territory_rules ORDER BY key`));

  app.put('/admin/rules', async (req) => {
    const admin = requireAdmin(req);
    const b = parse(z.record(z.string().max(40), z.number().min(0).max(100_000)), req.body);
    for (const [k, v] of Object.entries(b)) {
      const r = await q(`UPDATE territory_rules SET value = $2 WHERE key = $1 RETURNING key`, [k, v]);
      if (!r.length) throw bad(`Unknown rule ${k}`);
    }
    invalidateRules();
    await audit(admin, 'rules.update', null, b);
    return q(`SELECT * FROM territory_rules ORDER BY key`);
  });

  app.get('/admin/restricted-zones', async () =>
    q(`SELECT id, name, reason, created_at, ST_AsGeoJSON(geom)::json AS geometry FROM restricted_zones ORDER BY created_at DESC`));

  app.post('/admin/restricted-zones', async (req) => {
    const admin = requireAdmin(req);
    const b = parse(z.object({ name: z.string().min(2).max(120), reason: z.string().max(60).default('private'), geometry: geojsonPolygon, releaseCells: z.boolean().default(true) }), req.body);
    const r = await tx(async (c) => {
      const zone = await one(
        `INSERT INTO restricted_zones (name, reason, geom, created_by)
         VALUES ($1, $2, ST_Multi(ST_SetSRID(ST_GeomFromGeoJSON($3), 4326)), $4) RETURNING id`,
        [b.name, b.reason, JSON.stringify(b.geometry), admin], c);
      let released = 0;
      if (b.releaseCells) {
        const rows = await q(
          `DELETE FROM territory_cells t USING restricted_zones z WHERE z.id = $1 AND ST_Intersects(t.geom, z.geom)
           RETURNING t.owner_user_id, t.owner_group_id`, [zone.id], c);
        await decrementOwners(c, rows);
        released = rows.length;
      }
      return { id: zone.id, releasedCells: released };
    });
    await audit(admin, 'zone.create', r.id, { name: b.name });
    return r;
  });

  app.delete('/admin/restricted-zones/:id', async (req) => {
    const admin = requireAdmin(req);
    const { id } = parse(z.object({ id: uuid }), req.params);
    await q(`DELETE FROM restricted_zones WHERE id = $1`, [id]);
    await audit(admin, 'zone.delete', id);
    return { deleted: true };
  });

  app.get('/admin/landmarks', async () =>
    q(`SELECT id, name, description, radius_m, bonus_xp, city_id, active, ST_Y(location::geometry) AS lat, ST_X(location::geometry) AS lng,
              (SELECT COUNT(*) FROM landmark_visits v WHERE v.landmark_id = l.id)::int AS visits
         FROM landmarks l ORDER BY name`));

  app.post('/admin/landmarks', async (req) => {
    const admin = requireAdmin(req);
    const b = parse(z.object({
      name: z.string().min(2).max(120), description: z.string().max(500).optional(), lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180),
      radiusM: z.number().int().min(15).max(500).default(60), bonusXp: z.number().int().min(0).max(10_000).default(250), cityId: z.string().optional(),
    }), req.body);
    const r = await one(
      `INSERT INTO landmarks (name, description, location, radius_m, bonus_xp, city_id)
       VALUES ($1, $2, ST_SetSRID(ST_MakePoint($3, $4), 4326)::geography, $5, $6, $7) RETURNING id`,
      [b.name, b.description ?? null, b.lng, b.lat, b.radiusM, b.bonusXp, b.cityId ?? null]);
    await audit(admin, 'landmark.create', r.id, b);
    return r;
  });

  app.patch('/admin/landmarks/:id', async (req) => {
    const admin = requireAdmin(req);
    const { id } = parse(z.object({ id: uuid }), req.params);
    const b = parse(z.object({ active: z.boolean() }), req.body);
    await q(`UPDATE landmarks SET active = $2 WHERE id = $1`, [id, b.active]);
    await audit(admin, 'landmark.update', id, b);
    return { ok: true };
  });

  app.get('/admin/audit', async (req) => {
    const p = parse(pageQuery, req.query);
    return q(`SELECT a.*, u.username AS admin FROM audit_log a LEFT JOIN users u ON u.id = a.admin_id ORDER BY a.created_at DESC LIMIT $1 OFFSET $2`, [p.limit, p.offset]);
  });
}
