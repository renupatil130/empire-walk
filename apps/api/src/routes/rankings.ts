import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { CELL_AREA_M2, EMPIRE_LEVELS } from '@empire/shared';
import { one, q } from '../db';
import { parse } from '../http';
import { istDayStart } from '../services/coins';

const DAY = 86_400_000;
const IST = 330 * 60_000;

/** Calendar periods in India time: week starts Monday 00:00, month on the 1st. */
export function periodStart(period: 'week' | 'month', now = Date.now()) {
  const day = istDayStart(now);
  const d = new Date(day + IST);
  if (period === 'week') return new Date(day - ((d.getUTCDay() + 6) % 7) * DAY);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) - IST);
}

const SCOPE_COL = { district: 'district_id', state: 'state_id', national: 'country_id' } as const;

export async function rankingRoutes(app: FastifyInstance) {
  /**
   * board=5k        fastest verified 5 km (scope=district|state|national)
   * board=district  players in a district  (view=regions → districts of a state)
   * board=state     players in a state     (view=regions → states of India)
   * board=national  players across India   (view=regions → states of India)
   * metric=territory|distance for the regional boards; period=week|month.
   */
  app.get('/rankings', async (req) => {
    const b = parse(z.object({
      board: z.enum(['5k', 'district', 'state', 'national']),
      period: z.enum(['week', 'month']).default('week'),
      metric: z.enum(['territory', 'distance']).default('territory'),
      view: z.enum(['players', 'regions']).default('players'),
      scope: z.enum(['district', 'state', 'national']).default('national'),
      regionId: z.string().max(80).optional(),
      limit: z.coerce.number().int().min(1).max(100).default(50),
    }), req.query);
    const me = req.user?.id ?? null;
    const u = me ? await one(`SELECT district_id, state_id FROM users WHERE id = $1`, [me]) : null;
    const since = periodStart(b.period);
    const scope = b.board === '5k' ? b.scope : b.board;
    const regionId = b.regionId ?? (scope === 'district' ? u?.district_id : scope === 'state' ? u?.state_id : 'in') ?? null;
    const region = regionId ? await one(`SELECT id, name, level, parent_id FROM regions WHERE id = $1`, [regionId]) : null;
    const base = { board: b.board, period: b.period, since, metric: b.metric, view: b.view, scope, region };

    if (scope !== 'national' && !region) {
      return { ...base, rows: [], me: null, needsRegion: true };
    }

    // Region-vs-region rankings.
    if (b.view === 'regions' && b.board !== '5k') {
      const col = b.board === 'district' ? 'district_id' : 'state_id';
      const parent = b.board === 'district' ? (region?.level === 'district' ? region.parent_id : region?.id) : 'in';
      const val = b.metric === 'territory' ? 'SUM(s.new_cells)' : 'SUM(s.distance_m)';
      const rows = await q(
        `SELECT r.id, r.name, ${val}::float AS value, COUNT(DISTINCT s.user_id)::int AS players,
                RANK() OVER (ORDER BY ${val} DESC) AS rank
           FROM activity_sessions s JOIN regions r ON r.id = s.${col}
          WHERE s.status = 'verified' AND s.ended_at >= $1 AND r.parent_id = $2
          GROUP BY r.id, r.name HAVING ${val} > 0 ORDER BY value DESC LIMIT $3`,
        [since, parent, b.limit]);
      const mine = b.board === 'district' ? u?.district_id : u?.state_id;
      return { ...base, unit: b.metric === 'territory' ? 'cells' : 'm', rows, mine };
    }

    const filter = scope === 'national' ? `s.country_id = 'in'` : `s.${SCOPE_COL[scope]} = $2`;
    const agg = b.board === '5k' ? 'MIN(s.best_5k_s)' : b.metric === 'territory' ? 'SUM(s.new_cells)' : 'SUM(s.distance_m)';
    const order = b.board === '5k' ? 'ASC' : 'DESC';
    const extra = b.board === '5k' ? 'AND s.best_5k_s IS NOT NULL' : '';
    const sql = `
      WITH agg AS (
        SELECT s.user_id, ${agg}::float AS value FROM activity_sessions s
         WHERE s.status = 'verified' AND s.ended_at >= $1 AND ${filter} ${extra}
         GROUP BY s.user_id HAVING ${agg} > 0
      ), ranked AS (SELECT user_id, value, RANK() OVER (ORDER BY value ${order}) AS rank FROM agg)
      SELECT r.rank::int, r.value, u.id, u.username, u.empire_name AS title, u.avatar_url, u.color, u.level, u.crest,
             d.name AS district, st.name AS state
        FROM ranked r JOIN users u ON u.id = r.user_id AND u.banned_at IS NULL
        LEFT JOIN regions d ON d.id = u.district_id LEFT JOIN regions st ON st.id = u.state_id`;
    const params = scope === 'national' ? [since] : [since, region!.id];
    const rows = await q(`${sql} ORDER BY r.rank LIMIT ${b.limit}`, params);
    const mine = me ? (await q(`${sql} WHERE r.user_id = $${params.length + 1}`, [...params, me]))[0] ?? null : null;
    const shape = (r: any) => r && ({
      ...r, levelTitle: EMPIRE_LEVELS[r.level - 1]?.title,
      areaM2: b.board !== '5k' && b.metric === 'territory' ? Math.round(r.value * CELL_AREA_M2) : undefined,
    });
    return { ...base, unit: b.board === '5k' ? 's' : b.metric === 'territory' ? 'cells' : 'm', rows: rows.map(shape), me: shape(mine) };
  });

  app.get('/regions', async (req) => {
    const b = parse(z.object({ parent: z.string().max(80).default('in') }), req.query);
    return q(`SELECT id, name, level FROM regions WHERE parent_id = $1 ORDER BY name`, [b.parent]);
  });

  app.get('/regions/locate', async (req) => {
    const b = parse(z.object({ lat: z.coerce.number(), lng: z.coerce.number() }), req.query);
    return one(
      `SELECT d.id AS district_id, d.name AS district, s.id AS state_id, s.name AS state FROM regions d JOIN regions s ON s.id = d.parent_id
        WHERE d.level = 'district' AND ST_Contains(d.geom, ST_SetSRID(ST_MakePoint($2, $1), 4326)) LIMIT 1`, [b.lat, b.lng]);
  });
}
