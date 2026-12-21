import { REWARDS } from '@empire/shared';
import { one, pool, q, tx } from '../db';
import { battleScores } from '../routes/game';
import { notify } from './notify';
import { grantAchievement } from './progress';
import { getRules } from './rules';
import { decrementOwners } from './territory';
import { ensureDrops, goldWindow } from './coins';
import { notify as notifyUser } from './notify';

/** Run `fn` at most once per `everyMs` across all API instances (Postgres advisory lock + job_runs). */
async function runOnce(name: string, everyMs: number, fn: () => Promise<void>) {
  const c = await pool.connect();
  try {
    const { rows } = await c.query(`SELECT pg_try_advisory_lock(hashtext($1)) AS ok`, [name]);
    if (!rows[0].ok) return;
    try {
      const last = await one(`SELECT last_run FROM job_runs WHERE name = $1`, [name], c);
      if (last && Date.now() - new Date(last.last_run).getTime() < everyMs) return;
      await fn();
      await q(`INSERT INTO job_runs (name, last_run) VALUES ($1, now()) ON CONFLICT (name) DO UPDATE SET last_run = now()`, [name], c);
    } finally {
      await c.query(`SELECT pg_advisory_unlock(hashtext($1))`, [name]);
    }
  } finally {
    c.release();
  }
}

/** Daily upkeep: coins for active territory, release abandoned cells, prune raw GPS. */
export async function dailyUpkeep() {
  const rules = await getRules();
  await tx(async (c) => {
    await q(
      `WITH x AS (
         SELECT owner_user_id AS uid, FLOOR(COUNT(*) * $2::float8)::int AS amt FROM territory_cells
          WHERE last_owner_activity_at > now() - ($1 || ' days')::interval AND owner_user_id IS NOT NULL
          GROUP BY owner_user_id
       ), upd AS (
         UPDATE users u SET bronze_coins = u.bronze_coins + x.amt FROM x
          WHERE u.id = x.uid AND x.amt > 0 RETURNING u.id, u.bronze_coins, x.amt
       )
       INSERT INTO coin_ledger (user_id, kind, amount, balance, reason, ref_type)
       SELECT id, 'bronze', amt, bronze_coins, 'territory_upkeep', 'daily' FROM upd`,
      [String(rules.activeWindowDays), REWARDS.coinsPerActiveCellDaily], c);
    const released = await q(
      `DELETE FROM territory_cells WHERE last_owner_activity_at < now() - ($1 || ' days')::interval RETURNING owner_user_id, owner_group_id`,
      [String(rules.releaseAfterDays)], c);
    await decrementOwners(c, released);
  });
  await q(`DELETE FROM session_points sp USING activity_sessions s
            WHERE s.id = sp.session_id AND s.ended_at < now() - ($1 || ' days')::interval
              AND (s.status = 'verified' OR s.reviewed_at IS NOT NULL)`, [String(rules.pointRetentionDays)]);
}

/** Start scheduled city battles and settle finished ones. */
export async function settleBattles() {
  await q(`UPDATE battles SET status = 'active' WHERE kind = 'city_conquest' AND status = 'pending' AND starts_at <= now()`);
  await q(`UPDATE battles SET status = 'declined' WHERE kind = 'group_vs_group' AND status = 'pending' AND created_at < now() - interval '3 days'`);
  const due = await q(`SELECT * FROM battles WHERE status = 'active' AND ends_at <= now()`);
  for (const b of due) {
    await tx(async (c) => {
      const scores = await battleScores(b, c);
      const sorted = [...scores].sort((x, y) => y.score - x.score);
      const winner = sorted[0] && sorted[0].score > 0 && (sorted.length < 2 || sorted[0].score > sorted[1].score) ? sorted[0].groupId : null;
      await q(`UPDATE battles SET status = 'finished', winner_group_id = $2 WHERE id = $1`, [b.id, winner], c);
      const groupIds = b.kind === 'group_vs_group' ? [b.group_a, b.group_b] : scores.map((s) => s.groupId);
      const members = await q(`SELECT user_id, group_id FROM group_members WHERE group_id = ANY($1)`, [groupIds], c);
      if (winner) {
        await q(`UPDATE groups SET xp = xp + $2 WHERE id = $1`, [winner, b.reward_xp], c);
        await q(`INSERT INTO group_achievements (group_id, key) VALUES ($1, 'battle_victor') ON CONFLICT DO NOTHING`, [winner], c);
      }
      for (const m of members) {
        const won = m.group_id === winner;
        if (won) {
          await q(`UPDATE users SET xp = xp + $2 WHERE id = $1`, [m.user_id, Math.round(b.reward_xp / 4)], c);
          await grantAchievement(c, m.user_id, 'battle_victor');
        }
        await notify(m.user_id, 'battle_end', won ? '🏆 Victory!' : 'Battle over', won ? `${b.title}: your empire won!` : `${b.title} has ended.`, { battleId: b.id }, c);
      }
    });
  }
}

/** Create this window's gold/silver drops for every active spot. */
export async function refreshDrops() {
  const spots = await q<{ id: string }>(`SELECT id FROM coin_spots WHERE active`);
  for (let i = 0; i < spots.length; i += 500) await ensureDrops(spots.slice(i, i + 500).map((s) => s.id));
}

/** Sunday morning: tell recently active players that gold has appeared. */
export async function goldRushAnnouncement() {
  if (!goldWindow().live) return;
  const users = await q<{ id: string }>(
    `SELECT DISTINCT u.id FROM users u JOIN activity_sessions s ON s.user_id = u.id
      WHERE s.ended_at > now() - interval '30 days' AND u.banned_at IS NULL
        AND EXISTS (SELECT 1 FROM coin_spots cs WHERE cs.active AND cs.district_id = u.district_id AND 'gold' = ANY(cs.kinds))`);
  for (const u of users) await notifyUser(u.id, 'gold_rush', '👑 Gold rush!', 'Gold coins have appeared across your city. They vanish at midnight.', {});
}

export function startJobs(log: { error: (o: unknown, m?: string) => void }) {
  const tick = async () => {
    try {
      await runOnce('battles', 5 * 60_000, settleBattles);
      await runOnce('daily_upkeep', 24 * 3600_000, dailyUpkeep);
      await runOnce('coin_drops', 3600_000, refreshDrops);
      const istHour = new Date(Date.now() + 330 * 60_000).getUTCHours();
      if (goldWindow().live && istHour >= 8) await runOnce('gold_rush', 6 * 86_400_000, goldRushAnnouncement);
    } catch (e) {
      log.error(e, 'background job failed');
    }
  };
  const t = setInterval(tick, 5 * 60_000);
  setTimeout(tick, 10_000);
  return () => clearInterval(t);
}
