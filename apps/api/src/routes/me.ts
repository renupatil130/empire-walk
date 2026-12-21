import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { CELL_AREA_M2, EMPIRE_LEVELS, presenceCell, progressToNext } from '@empire/shared';
import { one, q, tx } from '../db';
import { decrementOwners } from '../services/territory';
import { bad, parse, userId } from '../http';
import { ACHIEVEMENTS, GAME_TZ } from '../services/progress';
import { saveImage } from '../uploads';

export const crestSchema = z.object({
  shield: z.enum(['heater', 'round', 'kite', 'banner']).optional(),
  division: z.enum(['plain', 'per-pale', 'per-fess', 'quarterly', 'chevron', 'bend']).optional(),
  emblem: z.enum(['crown', 'tower', 'sun', 'star', 'swords', 'lion', 'eagle', 'flame', 'mountain', 'lotus']).optional(),
  primary: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
  secondary: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
  metal: z.enum(['gold', 'silver']).optional(),
}).strict();

export function serializeMe(u: any) {
  const lvl = EMPIRE_LEVELS[u.level - 1];
  return {
    id: u.id, username: u.username, empireName: u.empire_name, avatarUrl: u.avatar_url, bio: u.bio, color: u.color,
    level: u.level, levelTitle: lvl.title, levelBadge: lvl.badge, cityId: u.city_id, email: u.email, phone: u.phone,
    role: u.role, groupId: u.group_id, mapTheme: u.map_theme, weightKg: u.weight_kg, crest: u.crest ?? {}, title: u.title,
    region: u.district_id ? { districtId: u.district_id, district: u.district_name, stateId: u.state_id, state: u.state_name } : null,
    hasHome: !!u.has_home,
    stats: {
      xp: Number(u.xp), gold: Number(u.gold_coins), silver: Number(u.silver_coins), bronze: Number(u.bronze_coins), totalDistanceM: u.total_distance_m, walkDistanceM: u.walk_distance_m,
      runDistanceM: u.run_distance_m, totalSteps: Number(u.total_steps), caloriesKcal: Number(u.calories_kcal),
      activeTimeS: Number(u.active_time_s), cellsOwned: u.cells_owned, areaM2: Math.round(u.cells_owned * CELL_AREA_M2),
      contributionPoints: Number(u.contribution_points), streakDays: u.streak_days,
    },
    privacy: {
      profilePublic: u.profile_public, showOnNearby: u.show_on_nearby, shareActivityFeed: u.share_activity_feed,
      homePrivacyRadiusM: u.home_privacy_radius_m,
    },
    locationConsentAt: u.location_consent_at,
  };
}

export async function meRoutes(app: FastifyInstance) {
  app.get('/me', async (req) => {
    const u = await one(`SELECT u.*, u.home_point IS NOT NULL AS has_home, d.name AS district_name, st.name AS state_name FROM users u LEFT JOIN regions d ON d.id = u.district_id LEFT JOIN regions st ON st.id = u.state_id WHERE u.id = $1`, [userId(req)]);
    const me = serializeMe(u);
    return { ...me, progress: progressToNext({ xp: me.stats.xp, cells: me.stats.cellsOwned, distanceKm: me.stats.totalDistanceM / 1000 }) };
  });

  app.patch('/me', async (req) => {
    const id = userId(req);
    const b = parse(z.object({
      empireName: z.string().trim().min(3).max(40).optional(),
      bio: z.string().max(160).optional(),
      cityId: z.string().max(64).nullable().optional(),
      weightKg: z.number().min(25).max(300).optional(),
      mapTheme: z.string().max(40).optional(),
      crest: crestSchema.optional(),
      title: z.string().trim().max(40).nullable().optional(),
      locationConsent: z.boolean().optional(),
      privacy: z.object({
        profilePublic: z.boolean().optional(),
        showOnNearby: z.boolean().optional(),
        shareActivityFeed: z.boolean().optional(),
        homePrivacyRadiusM: z.number().int().min(0).max(1000).optional(),
      }).optional(),
      /** Set a private home location; territory within the privacy radius is never claimed or shown. */
      home: z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }).nullable().optional(),
    }), req.body);

    if (b.mapTheme && b.mapTheme !== 'neon_night') {
      const owned = await one(`SELECT 1 FROM user_items WHERE user_id = $1 AND item_key = $2`, [id, b.mapTheme]);
      if (!owned) throw bad('Unlock this map theme in the shop first');
    }
    if (b.cityId) {
      if (!(await one(`SELECT 1 FROM cities WHERE id = $1`, [b.cityId]))) throw bad('Unknown city');
    }
    const sets: string[] = [];
    const vals: unknown[] = [id];
    const set = (col: string, v: unknown, expr = `$${vals.length + 1}`) => { vals.push(v); sets.push(`${col} = ${expr}`); };
    if (b.empireName !== undefined) set('empire_name', b.empireName);
    if (b.bio !== undefined) set('bio', b.bio);
    if (b.cityId !== undefined) set('city_id', b.cityId);
    if (b.weightKg !== undefined) set('weight_kg', b.weightKg);
    if (b.mapTheme !== undefined) set('map_theme', b.mapTheme);
    if (b.crest !== undefined) set('crest', b.crest);
    if (b.title !== undefined) set('title', b.title);
    if (b.locationConsent !== undefined) sets.push(`location_consent_at = ${b.locationConsent ? 'now()' : 'NULL'}`);
    if (b.privacy?.profilePublic !== undefined) set('profile_public', b.privacy.profilePublic);
    if (b.privacy?.showOnNearby !== undefined) {
      set('show_on_nearby', b.privacy.showOnNearby);
      if (!b.privacy.showOnNearby) sets.push('presence_h3 = NULL');
    }
    if (b.privacy?.shareActivityFeed !== undefined) set('share_activity_feed', b.privacy.shareActivityFeed);
    if (b.privacy?.homePrivacyRadiusM !== undefined) set('home_privacy_radius_m', b.privacy.homePrivacyRadiusM);
    if (b.home === null) sets.push('home_point = NULL');
    else if (b.home) {
      vals.push(b.home.lng, b.home.lat);
      sets.push(`home_point = ST_SetSRID(ST_MakePoint($${vals.length - 1}, $${vals.length}), 4326)::geography`);
    }
    if (sets.length) await q(`UPDATE users SET ${sets.join(', ')} WHERE id = $1`, vals);
    const u = await one(`SELECT u.*, u.home_point IS NOT NULL AS has_home, d.name AS district_name, st.name AS state_name FROM users u LEFT JOIN regions d ON d.id = u.district_id LEFT JOIN regions st ON st.id = u.state_id WHERE u.id = $1`, [id]);
    return serializeMe(u);
  });

  app.post('/me/avatar', async (req) => {
    const url = await saveImage(req, 'avatars');
    await q(`UPDATE users SET avatar_url = $2 WHERE id = $1`, [userId(req), url]);
    return { avatarUrl: url };
  });

  app.post('/me/push-token', async (req) => {
    const b = parse(z.object({ token: z.string().max(200).nullable() }), req.body);
    await q(`UPDATE users SET push_token = $2 WHERE id = $1`, [userId(req), b.token]);
    return { ok: true };
  });

  /** Coarse presence for "players near me". Only a ~5 km² hex is stored, never the coordinate. */
  app.post('/me/presence', async (req) => {
    const b = parse(z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }), req.body);
    await q(`UPDATE users SET presence_h3 = CASE WHEN show_on_nearby THEN $2 ELSE NULL END, presence_at = now() WHERE id = $1`,
      [userId(req), presenceCell(b)]);
    return { ok: true };
  });

  app.get('/me/achievements', async (req) => {
    const rows = await q(`SELECT key, earned_at FROM user_achievements WHERE user_id = $1`, [userId(req)]);
    const earned = new Map(rows.map((r) => [r.key, r.earned_at]));
    return Object.entries(ACHIEVEMENTS).map(([key, a]) => ({ key, ...a, earnedAt: earned.get(key) ?? null }));
  });

  app.get('/me/levels', async () => EMPIRE_LEVELS);

  /** Daily/weekly/monthly activity buckets for charts. */
  app.get('/me/activity', async (req) => {
    const { range } = parse(z.object({ range: z.enum(['daily', 'weekly', 'monthly']).default('daily') }), req.query);
    const [unit, span] = range === 'daily' ? ['day', '14 days'] : range === 'weekly' ? ['week', '12 weeks'] : ['month', '12 months'];
    const rows = await q(
      `SELECT date_trunc($2, ended_at AT TIME ZONE $4) AS bucket,
              SUM(distance_m)::float AS distance_m, SUM(walk_distance_m)::float AS walk_m, SUM(run_distance_m)::float AS run_m,
              SUM(steps)::int AS steps, SUM(calories)::int AS calories, SUM(moving_time_s)::int AS active_s,
              SUM(new_cells)::int AS new_cells, COUNT(*)::int AS sessions
         FROM activity_sessions
        WHERE user_id = $1 AND status IN ('verified', 'flagged') AND ended_at > now() - $3::interval
        GROUP BY 1 ORDER BY 1`,
      [userId(req), unit, span, GAME_TZ]);
    return rows;
  });

  app.get('/me/items', async (req) =>
    q(`SELECT i.*, ui.acquired_at FROM user_items ui JOIN shop_items i ON i.key = ui.item_key WHERE ui.user_id = $1`, [userId(req)]));

  /** Right to erasure: removes the account, sessions and GPS points. Territory is released. */
  app.delete('/me', async (req) => {
    const id = userId(req);
    const g = await one(`SELECT id FROM groups WHERE leader_id = $1`, [id]);
    if (g) throw bad('Transfer group leadership or delete your group first');
    await tx(async (c) => {
      const released = await q(`DELETE FROM territory_cells WHERE owner_user_id = $1 RETURNING NULL::uuid AS owner_user_id, owner_group_id`, [id], c);
      await decrementOwners(c, released);
      await q(`DELETE FROM users WHERE id = $1`, [id], c);
    });
    return { deleted: true };
  });
}
