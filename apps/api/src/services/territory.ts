import { cellToWkt, REWARDS } from '@empire/shared';
import type { PoolClient } from 'pg';
import { q } from '../db';
import { emitTo } from '../realtime';
import { notify } from './notify';
import { getRules } from './rules';

export interface TerritoryResult {
  newCells: string[];
  ownRevisits: number;
  foreignVisits: number;
  /** owner user id → cells visited (for contribution notifications) */
  contributions: Map<string, number>;
  blockedCells: number;
  cappedCells: number;
}

interface Actor {
  id: string;
  username: string;
  color: string;
  groupId: string | null;
  cityId: string | null;
  homeWkt: string | null;
  homeRadiusM: number;
}

/**
 * Apply walked cells to the ownership map. Rules:
 *  - unclaimed cells → claimed by the walker (and their group, if any)
 *  - cells the walker or their group already owns → refreshed (keeps them active)
 *  - cells owned by someone else → ownership is preserved; the owner earns contribution
 *    points (once per visitor per cell per day) and the visitor earns exploration XP
 *  - cells in restricted zones or inside the walker's home privacy radius are ignored
 *  - stale cells (no owner activity for `releaseAfterDays`) are released and can be re-claimed
 */
export async function applyTerritory(
  c: PoolClient,
  actor: Actor,
  sessionId: string,
  walked: string[],
): Promise<TerritoryResult> {
  const result: TerritoryResult = {
    newCells: [], ownRevisits: 0, foreignVisits: 0, contributions: new Map(), blockedCells: 0, cappedCells: 0,
  };
  if (!walked.length) return result;
  const rules = await getRules();

  // 1. Public-space rule: drop restricted & home-privacy cells.
  const allowed = await q<{ h3: string }>(
    `WITH c AS (
        SELECT h3, ST_GeomFromText(wkt, 4326) AS g FROM unnest($1::text[], $2::text[]) AS t(h3, wkt)
     )
     SELECT h3 FROM c
      WHERE NOT EXISTS (SELECT 1 FROM restricted_zones r WHERE ST_Intersects(r.geom, c.g))
        AND ($3::text IS NULL OR $4::int <= 0
             OR NOT ST_DWithin(ST_GeogFromText($3), ST_Centroid(c.g)::geography, $4::int))`,
    [walked, walked.map(cellToWkt), actor.homeWkt, actor.homeRadiusM],
    c,
  );
  const cells = allowed.map((r) => r.h3);
  result.blockedCells = walked.length - cells.length;
  if (!cells.length) return result;

  // 2. Release stale cells so they can be claimed again.
  const released = await q<{ owner_user_id: string | null; owner_group_id: string | null }>(
    `DELETE FROM territory_cells
      WHERE h3 = ANY($1) AND last_owner_activity_at < now() - ($2 || ' days')::interval
      RETURNING owner_user_id, owner_group_id`,
    [cells, String(rules.releaseAfterDays)],
    c,
  );
  await decrementOwners(c, released);

  // 3. Lock current owners.
  const existing = await q<{ h3: string; owner_user_id: string | null; owner_group_id: string | null }>(
    `SELECT h3, owner_user_id, owner_group_id FROM territory_cells WHERE h3 = ANY($1) ORDER BY h3 FOR UPDATE`,
    [cells],
    c,
  );
  const byH3 = new Map(existing.map((e) => [e.h3, e]));
  const own: string[] = [];
  const foreign: { h3: string; owner: string | null }[] = [];
  let unclaimed: string[] = [];
  for (const h of cells) {
    const e = byH3.get(h);
    if (!e) unclaimed.push(h);
    else if (e.owner_user_id === actor.id || (actor.groupId && e.owner_group_id === actor.groupId)) own.push(h);
    else foreign.push({ h3: h, owner: e.owner_user_id });
  }

  // 4. Daily anti-farming cap on new claims.
  const [{ today }] = await q<{ today: number }>(
    `SELECT COALESCE(SUM(new_cells), 0)::int AS today FROM activity_sessions
      WHERE user_id = $1 AND ended_at >= date_trunc('day', now())`,
    [actor.id],
    c,
  );
  const remaining = Math.max(0, rules.maxNewCellsPerDay - today);
  if (unclaimed.length > remaining) {
    result.cappedCells = unclaimed.length - remaining;
    unclaimed = unclaimed.slice(0, remaining);
  }

  // 5. Claim.
  if (unclaimed.length) {
    const inserted = await q<{ h3: string }>(
      `INSERT INTO territory_cells (h3, geom, owner_user_id, owner_group_id, city_id, claimed_session_id, district_id)
       SELECT t.h3, g, $3, $4,
              COALESCE((SELECT id FROM cities WHERE ST_Contains(boundary, ST_Centroid(g)) LIMIT 1), $5),
              $6,
              (SELECT id FROM regions WHERE level = 'district' AND ST_Contains(geom, ST_Centroid(g)) LIMIT 1)
         FROM (SELECT h3, ST_GeomFromText(wkt, 4326) AS g FROM unnest($1::text[], $2::text[]) AS x(h3, wkt)) t
       ON CONFLICT (h3) DO NOTHING
       RETURNING h3`,
      [unclaimed, unclaimed.map(cellToWkt), actor.id, actor.groupId, actor.cityId, sessionId],
      c,
    );
    result.newCells = inserted.map((r) => r.h3);
    if (result.newCells.length) {
      await q(`UPDATE users SET cells_owned = cells_owned + $2 WHERE id = $1`, [actor.id, result.newCells.length], c);
      if (actor.groupId) {
        await q(`UPDATE groups SET cells_owned = cells_owned + $2 WHERE id = $1`, [actor.groupId, result.newCells.length], c);
        await q(`UPDATE group_members SET cells_claimed = cells_claimed + $3 WHERE group_id = $1 AND user_id = $2`,
          [actor.groupId, actor.id, result.newCells.length], c);
      }
    }
  }

  // 6. Refresh own cells.
  if (own.length) {
    await q(`UPDATE territory_cells SET last_owner_activity_at = now() WHERE h3 = ANY($1)`, [own], c);
    result.ownRevisits = own.length;
  }

  // 7. Contributions to other empires.
  if (foreign.length) {
    const pts = REWARDS.contributionPointsPerVisit;
    const visits = await q<{ h3: string; owner_id: string | null }>(
      `INSERT INTO cell_visits (h3, visitor_id, owner_id, session_id, points)
       SELECT h3, $3, owner, $4, $5 FROM unnest($1::text[], $2::uuid[]) AS t(h3, owner)
       ON CONFLICT DO NOTHING
       RETURNING h3, owner_id`,
      [foreign.map((f) => f.h3), foreign.map((f) => f.owner), actor.id, sessionId, pts],
      c,
    );
    result.foreignVisits = visits.length;
    if (visits.length) {
      await q(
        `UPDATE territory_cells SET visit_count = visit_count + 1, contribution_total = contribution_total + $2,
                last_visit_at = now()
          WHERE h3 = ANY($1)`,
        [visits.map((v) => v.h3), pts],
        c,
      );
      for (const v of visits) {
        if (!v.owner_id) continue;
        result.contributions.set(v.owner_id, (result.contributions.get(v.owner_id) ?? 0) + 1);
      }
      for (const [ownerId, n] of result.contributions) {
        await q(`UPDATE users SET contribution_points = contribution_points + $2 WHERE id = $1`, [ownerId, n * pts], c);
        await notify(
          ownerId,
          'territory_contribution',
          'Your empire is drawing visitors',
          `${actor.username} walked through ${n} of your territories (+${n * pts} empire points)`,
          { visitorId: actor.id, cells: n },
          c,
        );
        setImmediate(() =>
          emitTo(`user:${ownerId}`, 'territory:contribution', { ownerId, visitorId: actor.id, cells: n, points: n * pts }),
        );
      }
    }
  }

  if (result.newCells.length) {
    const payload = { userId: actor.id, groupId: actor.groupId, cells: result.newCells, color: actor.color };
    setImmediate(() => {
      if (actor.cityId) emitTo(`city:${actor.cityId}`, 'territory:claimed', payload);
      emitTo(`user:${actor.id}`, 'territory:claimed', payload);
    });
  }
  return result;
}

export async function decrementOwners(
  c: PoolClient,
  rows: { owner_user_id: string | null; owner_group_id: string | null }[],
) {
  const users = new Map<string, number>();
  const groups = new Map<string, number>();
  for (const r of rows) {
    if (r.owner_user_id) users.set(r.owner_user_id, (users.get(r.owner_user_id) ?? 0) + 1);
    if (r.owner_group_id) groups.set(r.owner_group_id, (groups.get(r.owner_group_id) ?? 0) + 1);
  }
  for (const [id, n] of users) await q(`UPDATE users SET cells_owned = GREATEST(0, cells_owned - $2) WHERE id = $1`, [id, n], c);
  for (const [id, n] of groups) await q(`UPDATE groups SET cells_owned = GREATEST(0, cells_owned - $2) WHERE id = $1`, [id, n], c);
}
