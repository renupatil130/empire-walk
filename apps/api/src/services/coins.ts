import { ACTIVITY_LIMITS, analyzeTrack, haversine } from '@empire/shared';
import type { PoolClient } from 'pg';
import { one, pool, q, tx } from '../db';
import { bad, conflict, notFound } from '../http';
import { notify } from './notify';
import { getRules } from './rules';
import { moveCoins } from './wallet';

/**
 * Gold & Silver coin spots.
 *  - Gold:   live every Sunday, 00:00–24:00 India time.
 *  - Silver: live in rolling 2-day windows (each spot can be collected once per window).
 * A drop can be collected by a limited number of players. Collecting requires being physically
 * within the spot's radius during an active, server-verified walk: the server checks the walker's
 * most recently uploaded GPS points, never a coordinate the phone just claims. Collected coins stay
 * "pending" until that walk is verified, and are voided if it is rejected.
 */

const IST_OFFSET_MS = 330 * 60_000;
const DAY = 86_400_000;

/** Start (UTC instant) of the India-time calendar day containing `t`. */
export function istDayStart(t: number) {
  return Math.floor((t + IST_OFFSET_MS) / DAY) * DAY - IST_OFFSET_MS;
}

export function goldWindow(now = Date.now()) {
  const day = istDayStart(now);
  const dow = new Date(day + IST_OFFSET_MS).getUTCDay(); // 0 = Sunday in IST
  const start = day - dow * DAY; // most recent Sunday 00:00 IST
  return { live: dow === 0, start: new Date(start), end: new Date(start + DAY), next: new Date(start + 7 * DAY) };
}

export function silverWindow(now = Date.now()) {
  const dayIdx = Math.floor((now + IST_OFFSET_MS) / DAY);
  const startIdx = dayIdx - (dayIdx % 2);
  const start = startIdx * DAY - IST_OFFSET_MS;
  return { live: true, start: new Date(start), end: new Date(start + 2 * DAY), next: new Date(start + 2 * DAY) };
}

/** Make sure the current drops exist for the given spots (idempotent). */
export async function ensureDrops(spotIds: string[], db: Pick<PoolClient, 'query'> = pool) {
  if (!spotIds.length) return;
  const r = await getRules();
  const g = goldWindow();
  const s = silverWindow();
  if (g.live) {
    await q(
      `INSERT INTO coin_drops (spot_id, kind, amount, starts_at, ends_at, max_claims)
       SELECT id, 'gold', $2, $3, $4, $5 FROM coin_spots WHERE id = ANY($1) AND active AND 'gold' = ANY(kinds)
       ON CONFLICT DO NOTHING`, [spotIds, r.goldPerDrop, g.start, g.end, r.goldDropMaxClaims], db);
  }
  await q(
    `INSERT INTO coin_drops (spot_id, kind, amount, starts_at, ends_at, max_claims)
     SELECT id, 'silver', $2, $3, $4, $5 FROM coin_spots WHERE id = ANY($1) AND active AND 'silver' = ANY(kinds)
     ON CONFLICT DO NOTHING`, [spotIds, r.silverPerDrop, s.start, s.end, r.silverDropMaxClaims], db);
}

export async function nearbyCoins(userId: string, lat: number, lng: number, radiusM = 3000) {
  const spots = await q<{ id: string }>(
    `SELECT id FROM coin_spots WHERE active AND ST_DWithin(location, ST_SetSRID(ST_MakePoint($2, $1), 4326)::geography, $3) LIMIT 300`,
    [lat, lng, radiusM]);
  await ensureDrops(spots.map((s) => s.id));
  const rows = await q(
    `SELECT s.id AS spot_id, s.name, s.category, s.radius_m, ST_Y(s.location::geometry) AS lat, ST_X(s.location::geometry) AS lng,
            ST_Distance(s.location, ST_SetSRID(ST_MakePoint($3, $2), 4326)::geography) AS distance_m,
            d.id AS drop_id, d.kind, d.amount, d.ends_at, d.max_claims - d.claims AS remaining,
            (c.user_id IS NOT NULL) AS collected
       FROM coin_spots s
       JOIN coin_drops d ON d.spot_id = s.id AND d.starts_at <= now() AND d.ends_at > now()
       LEFT JOIN coin_claims c ON c.drop_id = d.id AND c.user_id = $1
      WHERE s.id = ANY($4)
      ORDER BY distance_m`,
    [userId, lat, lng, spots.map((s) => s.id)]);
  const g = goldWindow();
  const s = silverWindow();
  return {
    gold: { live: g.live, endsAt: g.live ? g.end : null, nextAt: g.live ? g.next : g.next },
    silver: { endsAt: s.end, nextAt: s.next },
    drops: rows.map((r) => ({
      dropId: r.drop_id, spotId: r.spot_id, name: r.name, category: r.category, kind: r.kind, amount: r.amount,
      lat: r.lat, lng: r.lng, radiusM: r.radius_m, distanceM: Math.round(r.distance_m), remaining: Math.max(0, r.remaining),
      endsAt: r.ends_at, collected: r.collected,
    })),
  };
}

export async function claimDrop(userId: string, dropId: string, sessionId: string) {
  return tx(async (c) => {
    const s = await one(`SELECT id, status FROM activity_sessions WHERE id = $1 AND user_id = $2`, [sessionId, userId], c);
    if (!s) throw notFound('Session not found');
    if (s.status !== 'active') throw bad('Start a walk to collect coins');
    const d = await one(
      `SELECT d.*, s.radius_m, ST_Y(s.location::geometry) AS lat, ST_X(s.location::geometry) AS lng, s.name, s.active
         FROM coin_drops d JOIN coin_spots s ON s.id = d.spot_id WHERE d.id = $1 FOR UPDATE OF d`, [dropId], c);
    if (!d || !d.active) throw notFound('Coin spot not found');
    const now = Date.now();
    if (new Date(d.starts_at).getTime() > now || new Date(d.ends_at).getTime() <= now) throw bad('These coins are not available right now');
    if (d.claims >= d.max_claims) throw conflict('All coins here have been collected');

    // Proof of presence from the walker's own uploaded track (last ~3 minutes).
    const recent = (await q(
      `SELECT t, lat, lng, acc, spd, mocked FROM session_points WHERE session_id = $1 AND t > $2 ORDER BY seq`,
      [sessionId, now - 180_000], c)).map((r) => ({ t: Number(r.t), lat: r.lat, lng: r.lng, acc: r.acc ?? undefined, spd: r.spd ?? undefined, mocked: r.mocked }));
    if (recent.length < 3) throw bad('Keep walking for a moment so we can confirm your position');
    const last = recent[recent.length - 1];
    if (now - last.t > 60_000) throw bad('Waiting for a fresh GPS fix — try again in a few seconds');
    const check = analyzeTrack(recent, { stepsUnavailable: true, now });
    if (check.flags.some((f) => ['MOCK_LOCATION', 'TELEPORT', 'VEHICLE_SPEED', 'TIME_ANOMALY'].includes(f))) {
      throw bad('We could not verify your location');
    }
    if ((last.acc ?? 0) > ACTIVITY_LIMITS.maxAccuracyM) throw bad('GPS signal is too weak here, move into the open');
    const dist = haversine(last, { lat: d.lat, lng: d.lng });
    if (dist > d.radius_m + Math.min(15, last.acc ?? 0)) throw bad(`Get closer — you are ${Math.round(dist)} m away`);

    const ins = await q(
      `INSERT INTO coin_claims (drop_id, user_id, session_id, kind, amount) VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT DO NOTHING RETURNING drop_id`, [dropId, userId, sessionId, d.kind, d.amount], c);
    if (!ins.length) throw conflict('You already collected these coins');
    await q(`UPDATE coin_drops SET claims = claims + 1 WHERE id = $1`, [dropId], c);
    return { collected: true, kind: d.kind, amount: d.amount, pending: true, spot: d.name };
  });
}

export async function confirmClaimsForSession(c: PoolClient, sessionId: string) {
  const claims = await q(
    `UPDATE coin_claims SET status = 'confirmed' WHERE session_id = $1 AND status = 'pending' RETURNING user_id, kind, amount, drop_id`,
    [sessionId], c);
  for (const cl of claims) {
    await moveCoins(c, cl.user_id, cl.kind, cl.amount, 'coin_spot', { type: 'coin_drop', id: cl.drop_id });
  }
  if (claims.length) {
    const tot = (k: string) => claims.filter((x) => x.kind === k).reduce((a, x) => a + x.amount, 0);
    const parts = [tot('gold') && `${tot('gold')} gold`, tot('silver') && `${tot('silver')} silver`].filter(Boolean).join(' and ');
    await notify(claims[0].user_id, 'coins_confirmed', '🪙 Treasure secured', `${parts} coins added to your treasury`, { sessionId }, c);
  }
}

export async function voidClaimsForSession(c: PoolClient, sessionId: string) {
  const v = await q(`UPDATE coin_claims SET status = 'voided' WHERE session_id = $1 AND status = 'pending' RETURNING drop_id`, [sessionId], c);
  for (const x of v) await q(`UPDATE coin_drops SET claims = GREATEST(0, claims - 1) WHERE id = $1`, [x.drop_id], c);
}

/** Turn every active landmark into a coin spot (idempotent). */
export async function spotsFromLandmarks() {
  return q(
    `INSERT INTO coin_spots (name, location, radius_m, source, source_ref, category, district_id)
     SELECT l.name, l.location, GREATEST(l.radius_m, 30), 'landmark', 'landmark:' || l.id, 'landmark',
            (SELECT id FROM regions r WHERE r.level = 'district' AND ST_Contains(r.geom, l.location::geometry) LIMIT 1)
       FROM landmarks l WHERE l.active
     ON CONFLICT (source_ref) DO NOTHING RETURNING id`);
}
