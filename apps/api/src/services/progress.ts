import { levelFor } from '@empire/shared';
import type { PoolClient } from 'pg';
import { one, q } from '../db';
import { notify } from './notify';
import { moveCoins } from './wallet';

export const GAME_TZ = process.env.GAME_TIMEZONE ?? 'Asia/Kolkata';

export function periodKey(period: 'daily' | 'weekly' | 'special', d = new Date()): string {
  if (period === 'special') return 'special';
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: GAME_TZ, year: 'numeric', month: '2-digit', day: '2-digit' })
    .format(d); // YYYY-MM-DD
  if (period === 'daily') return parts;
  // ISO week number
  const [y, m, day] = parts.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, day));
  const dow = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - dow);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((date.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${date.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

export const ACHIEVEMENTS: Record<string, { title: string; description: string; badge: string; xp: number }> = {
  first_steps:      { title: 'First Steps',        description: 'Complete your first verified walk',            badge: '👣', xp: 50 },
  first_claim:      { title: 'Flag Planted',       description: 'Claim your first territory',                   badge: '🚩', xp: 50 },
  cells_100:        { title: 'Centurion',          description: 'Own 100 territory cells',                      badge: '🛡️', xp: 300 },
  cells_1000:       { title: 'Thousand Streets',   description: 'Own 1,000 territory cells',                    badge: '🗺️', xp: 1500 },
  km_10:            { title: 'Road Warrior',       description: 'Walk or run 10 km in total',                   badge: '🥾', xp: 150 },
  km_100:           { title: 'Century March',      description: 'Walk or run 100 km in total',                  badge: '🏅', xp: 1000 },
  run_5k:           { title: '5K Conqueror',       description: 'Run 5 km in a single session',                 badge: '⚡', xp: 300 },
  generous_host:    { title: 'Generous Host',      description: 'Earn 500 contribution points from visitors',   badge: '🏛️', xp: 400 },
  streak_7:         { title: 'Unbroken Week',      description: 'Stay active 7 days in a row',                  badge: '🔥', xp: 400 },
  streak_30:        { title: 'Iron Will',          description: 'Stay active 30 days in a row',                 badge: '💎', xp: 2000 },
  landmark_hunter:  { title: 'Landmark Hunter',    description: 'Visit a landmark',                             badge: '🗿', xp: 100 },
  expansionist:     { title: 'Expansionist',       description: 'Complete the weekly expansion challenge',      badge: '📈', xp: 0 },
  iron_legs:        { title: 'Iron Legs',          description: 'Complete the weekly 25 km challenge',          badge: '🦿', xp: 0 },
  group_founder:    { title: 'Founding Father',    description: 'Create an empire group',                       badge: '🏳️', xp: 100 },
  battle_victor:    { title: 'Battle Victor',      description: 'Win a group battle',                           badge: '⚔️', xp: 500 },
};

export async function grantAchievement(c: PoolClient, userId: string, key: string) {
  const def = ACHIEVEMENTS[key];
  if (!def) return false;
  const ins = await q(`INSERT INTO user_achievements (user_id, key) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING key`,
    [userId, key], c);
  if (!ins.length) return false;
  if (def.xp) await q(`UPDATE users SET xp = xp + $2 WHERE id = $1`, [userId, def.xp], c);
  await notify(userId, 'achievement', `${def.badge} ${def.title}`, def.description, { key }, c);
  const u = await one<{ share_activity_feed: boolean }>(`SELECT share_activity_feed FROM users WHERE id = $1`, [userId], c);
  if (u?.share_activity_feed) {
    await q(`INSERT INTO posts (user_id, kind, body, payload) VALUES ($1, 'achievement', $2, $3)`,
      [userId, `Unlocked ${def.badge} ${def.title}`, { key }], c);
  }
  return true;
}

export async function checkAchievements(c: PoolClient, userId: string, ctx: { runDistanceThisSession?: number; landmarks?: number } = {}) {
  const u = await one(
    `SELECT cells_owned, total_distance_m, contribution_points, streak_days FROM users WHERE id = $1`, [userId], c);
  if (!u) return;
  const checks: [string, boolean][] = [
    ['first_steps', true],
    ['first_claim', u.cells_owned >= 1],
    ['cells_100', u.cells_owned >= 100],
    ['cells_1000', u.cells_owned >= 1000],
    ['km_10', u.total_distance_m >= 10_000],
    ['km_100', u.total_distance_m >= 100_000],
    ['run_5k', (ctx.runDistanceThisSession ?? 0) >= 5000],
    ['generous_host', Number(u.contribution_points) >= 500],
    ['streak_7', u.streak_days >= 7],
    ['streak_30', u.streak_days >= 30],
    ['landmark_hunter', (ctx.landmarks ?? 0) > 0],
  ];
  for (const [k, ok] of checks) if (ok) await grantAchievement(c, userId, k);
}

export interface ChallengeDeltas {
  distance_m?: number;
  new_cells?: number;
  foreign_cells_visited?: number;
  sessions?: number;
  landmarks?: number;
  /** absolute value, not a delta */
  streak_days?: number;
  group_distance_m?: number;
}

/** Advance all active challenges for a user (and their group) and pay out completions. */
export async function advanceChallenges(c: PoolClient, userId: string, groupId: string | null, d: ChallengeDeltas) {
  const challenges = await q(
    `SELECT * FROM challenges WHERE active AND (starts_at IS NULL OR starts_at <= now()) AND (ends_at IS NULL OR ends_at > now())`,
    [], c);
  for (const ch of challenges) {
    const subject = ch.scope === 'group' ? groupId : userId;
    if (!subject) continue;
    const value = (d as any)[ch.metric];
    if (value == null || value === 0) continue;
    const key = periodKey(ch.period);
    const absolute = ch.metric === 'streak_days';
    const row = await one(
      `INSERT INTO challenge_progress (challenge_id, subject_id, period_key, progress)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (challenge_id, subject_id, period_key) DO UPDATE
         SET progress = CASE WHEN $5 THEN GREATEST(challenge_progress.progress, EXCLUDED.progress)
                             ELSE challenge_progress.progress + EXCLUDED.progress END
       RETURNING progress, completed_at`,
      [ch.id, subject, key, value, absolute], c);
    if (row && !row.completed_at && row.progress >= ch.target) {
      await q(`UPDATE challenge_progress SET completed_at = now() WHERE challenge_id = $1 AND subject_id = $2 AND period_key = $3`,
        [ch.id, subject, key], c);
      if (ch.scope === 'group') {
        await q(`UPDATE groups SET xp = xp + $2 WHERE id = $1`, [subject, ch.reward_xp], c);
        const members = await q(`SELECT user_id FROM group_members WHERE group_id = $1`, [subject], c);
        for (const m of members) {
          await moveCoins(c, m.user_id, 'bronze', ch.reward_coins, 'challenge', { type: 'challenge', id: ch.id });
          await notify(m.user_id, 'challenge_complete', 'Group challenge complete!', `${ch.title}: +${ch.reward_coins} bronze each`, { challengeId: ch.id }, c);
        }
      } else {
        await q(`UPDATE users SET xp = xp + $2 WHERE id = $1`, [userId, ch.reward_xp], c);
        await moveCoins(c, userId, 'bronze', ch.reward_coins, 'challenge', { type: 'challenge', id: ch.id });
        await notify(userId, 'challenge_complete', 'Challenge complete!', `${ch.title}: +${ch.reward_xp} XP, +${ch.reward_coins} bronze`, { challengeId: ch.id }, c);
        if (ch.reward_badge) await grantAchievement(c, userId, ch.reward_badge);
      }
    }
  }
}

/** Recompute level from stats; announce level-ups. */
export async function updateLevel(c: PoolClient, userId: string) {
  const u = await one(`SELECT xp, cells_owned, total_distance_m, level, share_activity_feed FROM users WHERE id = $1`, [userId], c);
  if (!u) return;
  const lvl = levelFor({ xp: Number(u.xp), cells: u.cells_owned, distanceKm: u.total_distance_m / 1000 });
  if (lvl.level !== u.level) {
    await q(`UPDATE users SET level = $2 WHERE id = $1`, [userId, lvl.level], c);
    if (lvl.level > u.level) {
      await notify(userId, 'level_up', `${lvl.badge} You are now a ${lvl.title}!`, 'Your empire has reached a new level.', { level: lvl.level }, c);
      if (u.share_activity_feed) {
        await q(`INSERT INTO posts (user_id, kind, body, payload) VALUES ($1, 'level_up', $2, $3)`,
          [userId, `Rose to ${lvl.badge} ${lvl.title}`, { level: lvl.level }], c);
      }
    }
  }
}
