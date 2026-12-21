import {
  ACTIVITY_LIMITS, analyzeTrack, estimateCalories, fastestSplitS, segmentsToCells, sessionRewards, TrackAnalysis, TrackPoint,
} from '@empire/shared';
import type { PoolClient } from 'pg';
import { one, q, tx } from '../db';
import { bad, notFound } from '../http';
import { emitTo } from '../realtime';
import { notify } from './notify';
import { advanceChallenges, checkAchievements, GAME_TZ, updateLevel } from './progress';
import { applyTerritory } from './territory';
import { moveCoins } from './wallet';
import { confirmClaimsForSession, voidClaimsForSession } from './coins';
import { postSystemMessage } from './chat';
import { regionsForPoint } from './regions';

const MAX_POINTS_PER_SESSION = 20_000;

export async function appendPoints(sessionId: string, userId: string, points: TrackPoint[], steps?: number) {
  return tx(async (c) => {
    const s = await one(`SELECT status FROM activity_sessions WHERE id = $1 AND user_id = $2 FOR UPDATE`, [sessionId, userId], c);
    if (!s) throw notFound('Session not found');
    if (s.status !== 'active') throw bad('Session is no longer active');
    const [{ n }] = await q<{ n: number }>(`SELECT COALESCE(MAX(seq), -1)::int + 1 AS n FROM session_points WHERE session_id = $1`, [sessionId], c);
    if (n + points.length > MAX_POINTS_PER_SESSION) throw bad('Too many points for one session');
    if (points.length) {
      await q(
        `INSERT INTO session_points (session_id, seq, t, lat, lng, acc, alt, spd, mocked)
         SELECT $1, $2 + ord - 1, t, lat, lng, acc, alt, spd, COALESCE(mocked, false)
           FROM unnest($3::bigint[], $4::float8[], $5::float8[], $6::real[], $7::real[], $8::real[], $9::boolean[])
                WITH ORDINALITY AS x(t, lat, lng, acc, alt, spd, mocked, ord)`,
        [sessionId, n, points.map((p) => p.t), points.map((p) => p.lat), points.map((p) => p.lng),
          points.map((p) => p.acc ?? null), points.map((p) => p.alt ?? null), points.map((p) => p.spd ?? null),
          points.map((p) => !!p.mocked)],
        c,
      );
    }
    if (steps != null) await q(`UPDATE activity_sessions SET steps = GREATEST(steps, $2) WHERE id = $1`, [sessionId, steps], c);
    return { received: points.length, total: n + points.length };
  });
}

async function loadPoints(c: PoolClient, sessionId: string): Promise<TrackPoint[]> {
  const rows = await q(`SELECT t, lat, lng, acc, alt, spd, mocked FROM session_points WHERE session_id = $1 ORDER BY seq`, [sessionId], c);
  return rows.map((r) => ({ t: Number(r.t), lat: r.lat, lng: r.lng, acc: r.acc ?? undefined, alt: r.alt ?? undefined, spd: r.spd ?? undefined, mocked: r.mocked }));
}

function routeWkt(a: TrackAnalysis): string | null {
  const pts = a.validSegments.length ? [a.validSegments[0].from, ...a.validSegments.map((s) => s.to)] : [];
  if (pts.length < 2) return null;
  return `LINESTRING(${pts.map((p) => `${p.lng} ${p.lat}`).join(',')})`;
}

/** Finish a session: validate the track, credit fitness, and (if verified) expand the empire. */
export async function finishSession(sessionId: string, userId: string, opts: { steps?: number; stepsUnavailable?: boolean }) {
  return tx(async (c) => {
    const s = await one(`SELECT * FROM activity_sessions WHERE id = $1 AND user_id = $2 FOR UPDATE`, [sessionId, userId], c);
    if (!s) throw notFound('Session not found');
    if (s.status !== 'active') throw bad('Session already finished');
    const steps = Math.max(s.steps ?? 0, opts.steps ?? 0);
    const points = await loadPoints(c, sessionId);
    const a = analyzeTrack(points, { reportedSteps: steps, stepsUnavailable: opts.stepsUnavailable, now: Date.now() });
    const user = await one(`SELECT weight_kg, last_active_date, streak_days FROM users WHERE id = $1 FOR UPDATE`, [userId], c);
    const calories = a.status === 'rejected' ? 0 : estimateCalories(a.walkDistanceM, a.runDistanceM, user.weight_kg);

    await q(
      `UPDATE activity_sessions SET
         status = $2, ended_at = now(), activity_type = $3, distance_m = $4, walk_distance_m = $5, run_distance_m = $6,
         discarded_m = $7, steps = $8, steps_unavailable = $9, calories = $10, moving_time_s = $11, avg_speed_mps = $12,
         fraud_score = $13, flags = $14, route = CASE WHEN $15::text IS NULL THEN NULL ELSE ST_GeomFromText($15, 4326) END,
         city_id = COALESCE(city_id, (SELECT id FROM cities WHERE ST_Contains(boundary, ST_SetSRID(ST_MakePoint($16, $17), 4326)) LIMIT 1))
       WHERE id = $1`,
      [sessionId, a.status, a.activityType, a.verifiedDistanceM, a.walkDistanceM, a.runDistanceM, a.discardedDistanceM,
        steps, !!opts.stepsUnavailable, calories, Math.round(a.movingTimeS), a.avgSpeedMps, a.fraudScore, a.flags,
        routeWkt(a), a.cleanedPoints[0]?.lng ?? 0, a.cleanedPoints[0]?.lat ?? 0],
      c,
    );

    const start = a.cleanedPoints[0];
    if (start) {
      const reg = await regionsForPoint(start.lat, start.lng, c);
      await q(`UPDATE activity_sessions SET country_id = $2, state_id = $3, district_id = $4, best_5k_s = $5 WHERE id = $1`,
        [sessionId, reg.countryId, reg.stateId, reg.districtId, a.status === 'rejected' ? null : fastestSplitS(a.validSegments)], c);
      if (reg.districtId && a.status !== 'rejected') {
        await q(`UPDATE users SET country_id = $2, state_id = $3, district_id = $4 WHERE id = $1`, [userId, reg.countryId, reg.stateId, reg.districtId], c);
      }
    }

    if (a.status === 'rejected') {
      await voidClaimsForSession(c, sessionId);
      await notify(userId, 'session_rejected', 'Activity not counted',
        'We could not verify this activity (unusual GPS or movement data). If this is a mistake you can contact support.',
        { sessionId, flags: a.flags }, c);
      return getSession(sessionId, userId, c);
    }

    // Fitness is credited for verified and flagged sessions; it is tracked separately from territory.
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: GAME_TZ }).format(new Date());
    await q(
      `UPDATE users SET
         total_distance_m = total_distance_m + $2, walk_distance_m = walk_distance_m + $3, run_distance_m = run_distance_m + $4,
         total_steps = total_steps + $5, calories_kcal = calories_kcal + $6, active_time_s = active_time_s + $7,
         streak_days = CASE WHEN last_active_date = $8::date THEN streak_days
                            WHEN last_active_date = $8::date - 1 THEN streak_days + 1 ELSE 1 END,
         last_active_date = $8::date
       WHERE id = $1`,
      [userId, a.verifiedDistanceM, a.walkDistanceM, a.runDistanceM, steps, calories, Math.round(a.movingTimeS), today],
      c,
    );

    if (a.status === 'verified') {
      await grantSessionRewards(c, sessionId, a);
    } else {
      await notify(userId, 'session_review', 'Activity under review',
        'Your fitness stats were saved. Territory from this activity will be added once it passes a quick review.',
        { sessionId }, c);
    }
    return getSession(sessionId, userId, c);
  });
}

/**
 * Territory + XP/coins + challenges + achievements for a session. Idempotent via
 * `territory_applied`. Called on finish (verified) or by an admin approving a flagged session.
 */
export async function grantSessionRewards(c: PoolClient, sessionId: string, analysis?: TrackAnalysis) {
  const s = await one(`SELECT * FROM activity_sessions WHERE id = $1 FOR UPDATE`, [sessionId], c);
  if (!s || s.territory_applied) return;
  const a = analysis ?? analyzeTrack(await loadPoints(c, sessionId), {
    reportedSteps: s.steps, stepsUnavailable: s.steps_unavailable, now: new Date(s.ended_at ?? Date.now()).getTime() + 60_000,
  });
  const u = await one(
    `SELECT id, username, color, group_id, city_id, home_privacy_radius_m, ST_AsText(home_point::geometry) AS home_wkt,
            share_activity_feed
       FROM users WHERE id = $1`, [s.user_id], c);

  const walked = a.verifiedDistanceM >= ACTIVITY_LIMITS.minSessionDistanceM ? segmentsToCells(a.validSegments) : [];
  const t = await applyTerritory(c, {
    id: u.id, username: u.username, color: u.color, groupId: u.group_id, cityId: u.city_id ?? s.city_id,
    homeWkt: u.home_wkt, homeRadiusM: u.home_privacy_radius_m,
  }, sessionId, walked);

  // Landmarks touched by the verified route.
  let landmarks = 0;
  if (s.route || a.validSegments.length) {
    const lm = await q(
      `INSERT INTO landmark_visits (landmark_id, user_id)
       SELECT l.id, $2 FROM landmarks l, activity_sessions s
        WHERE s.id = $1 AND s.route IS NOT NULL AND l.active
          AND ST_DWithin(l.location, s.route::geography, l.radius_m)
       ON CONFLICT DO NOTHING RETURNING landmark_id`,
      [sessionId, s.user_id], c);
    landmarks = lm.length;
  }

  const r = sessionRewards({
    verifiedDistanceM: a.verifiedDistanceM, newCells: t.newCells.length, ownRevisits: t.ownRevisits,
    foreignVisits: t.foreignVisits, landmarks,
  });
  await q(`UPDATE users SET xp = xp + $2 WHERE id = $1`, [s.user_id, r.xp], c);
  await moveCoins(c, s.user_id, 'bronze', r.coins, 'walk', { type: 'session', id: sessionId });
  await q(
    `UPDATE activity_sessions SET territory_applied = true, status = 'verified', new_cells = $2, revisited_cells = $3,
            foreign_cells = $4, xp_earned = $5, coins_earned = $6, group_id = $7
      WHERE id = $1`,
    [sessionId, t.newCells.length, t.ownRevisits, t.foreignVisits, r.xp, r.coins, u.group_id], c);

  await confirmClaimsForSession(c, sessionId);

  if (u.group_id) {
    if (t.newCells.length >= 10) {
      await postSystemMessage(c, u.group_id, `⚔️ ${u.username} conquered ${t.newCells.length} new territories on a ${(a.verifiedDistanceM / 1000).toFixed(1)} km ${a.activityType}`,
        { kind: 'conquest', userId: u.id, newCells: t.newCells.length });
    }
    await q(`UPDATE groups SET total_distance_m = total_distance_m + $2, xp = xp + $3 WHERE id = $1`,
      [u.group_id, a.verifiedDistanceM, r.xp], c);
    await q(`UPDATE group_members SET distance_m = distance_m + $3, xp = xp + $4 WHERE group_id = $1 AND user_id = $2`,
      [u.group_id, s.user_id, a.verifiedDistanceM, r.xp], c);
    const ev = { groupId: u.group_id, userId: u.id, username: u.username, distanceM: a.verifiedDistanceM, newCells: t.newCells.length };
    setImmediate(() => emitTo(`group:${u.group_id}`, 'group:activity', ev));
  }

  if (t.newCells.length > 0) {
    await notify(s.user_id, 'empire_grew', 'Your empire grew!',
      `+${t.newCells.length} territories claimed${t.cappedCells ? ` (daily cap reached, ${t.cappedCells} left unclaimed)` : ''}`,
      { sessionId, newCells: t.newCells.length }, c);
    if (u.share_activity_feed && t.newCells.length >= 10) {
      await q(`INSERT INTO posts (user_id, kind, body, payload) VALUES ($1, 'expansion', $2, $3)`,
        [s.user_id, `Expanded the empire by ${t.newCells.length} territories on a ${(a.verifiedDistanceM / 1000).toFixed(1)} km ${a.activityType}`,
          { sessionId, newCells: t.newCells.length, distanceM: a.verifiedDistanceM }], c);
    }
  }

  const streak = (await one(`SELECT streak_days FROM users WHERE id = $1`, [s.user_id], c)).streak_days;
  await advanceChallenges(c, s.user_id, u.group_id, {
    distance_m: a.verifiedDistanceM, new_cells: t.newCells.length, foreign_cells_visited: t.foreignVisits,
    sessions: 1, landmarks, streak_days: streak, group_distance_m: a.verifiedDistanceM,
  });
  await checkAchievements(c, s.user_id, { runDistanceThisSession: a.runDistanceM, landmarks });
  await updateLevel(c, s.user_id);
}

export async function getSession(sessionId: string, userId: string | null, c?: PoolClient) {
  const s = await one(
    `SELECT id, status, activity_type, started_at, ended_at, distance_m, steps, calories, moving_time_s, avg_speed_mps,
            new_cells, revisited_cells, foreign_cells, xp_earned, coins_earned, fraud_score, flags,
            CASE WHEN route IS NULL THEN NULL ELSE ST_AsGeoJSON(route)::json END AS route
       FROM activity_sessions WHERE id = $1 AND ($2::uuid IS NULL OR user_id = $2)`,
    [sessionId, userId], c);
  if (!s) throw notFound('Session not found');
  return {
    id: s.id, status: s.status, activityType: s.activity_type, startedAt: s.started_at, endedAt: s.ended_at,
    distanceM: s.distance_m, steps: s.steps, calories: s.calories, movingTimeS: s.moving_time_s, avgSpeedMps: s.avg_speed_mps,
    newCells: s.new_cells, revisitedCells: s.revisited_cells, foreignCells: s.foreign_cells, xpEarned: s.xp_earned,
    coinsEarned: s.coins_earned, fraudScore: s.fraud_score, flags: s.flags, route: s.route,
  };
}
