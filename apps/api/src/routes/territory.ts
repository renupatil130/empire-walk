import type { FastifyInstance } from 'fastify';
import { gridDisk } from 'h3-js';
import { z } from 'zod';
import { CELL_AREA_M2, cellPolygon, EMPIRE_LEVELS, presenceCell } from '@empire/shared';
import { one, q } from '../db';
import { bad, notFound, parse, userId, uuid } from '../http';
import { getRules } from '../services/rules';

const round = (n: number) => Math.round(n * 1e6) / 1e6;

export async function territoryRoutes(app: FastifyInstance) {
  /**
   * Map data for the visible viewport. Zoomed in → individual hex cells with polygons.
   * Zoomed out → one aggregated marker per ~1 km grid square showing the dominant empire.
   */
  app.get('/territory', async (req) => {
    const b = parse(z.object({
      bbox: z.string().regex(/^-?[\d.]+,-?[\d.]+,-?[\d.]+,-?[\d.]+$/),
      groups: z.enum(['true', 'false']).default('false'),
    }), req.query);
    const [minLng, minLat, maxLng, maxLat] = b.bbox.split(',').map(Number);
    if (minLng >= maxLng || minLat >= maxLat) throw bad('Invalid bbox');
    const area = (maxLng - minLng) * (maxLat - minLat);
    const rules = await getRules();
    const env = [minLng, minLat, maxLng, maxLat];

    if (area > 0.02) {
      const clusters = await q(
        `WITH g AS (
           SELECT ST_SnapToGrid(ST_Centroid(geom), 0.01) AS cell, COALESCE($5::boolean AND owner_group_id IS NOT NULL, false) AS by_group,
                  CASE WHEN $5 AND owner_group_id IS NOT NULL THEN owner_group_id ELSE owner_user_id END AS owner, COUNT(*) AS n
             FROM territory_cells
            WHERE geom && ST_MakeEnvelope($1, $2, $3, $4, 4326)
            GROUP BY 1, 2, 3
         ), ranked AS (
           SELECT *, SUM(n) OVER (PARTITION BY cell) AS total, ROW_NUMBER() OVER (PARTITION BY cell ORDER BY n DESC) AS rk FROM g
         )
         SELECT ST_X(cell) AS lng, ST_Y(cell) AS lat, total::int, n::int AS owner_cells, by_group, owner,
                COALESCE(gr.color, u.color) AS color, COALESCE(gr.name::text, u.empire_name) AS name
           FROM ranked r LEFT JOIN users u ON NOT r.by_group AND u.id = r.owner LEFT JOIN groups gr ON r.by_group AND gr.id = r.owner
          WHERE rk = 1 LIMIT 3000`,
        [...env, b.groups === 'true']);
      return { mode: 'clusters', clusters };
    }

    const rows = await q(
      `SELECT t.h3, t.owner_user_id, t.owner_group_id, t.visit_count,
              t.last_owner_activity_at < now() - ($5 || ' days')::interval AS fading,
              u.color AS user_color, u.empire_name, u.username, g.color AS group_color, g.name AS group_name
         FROM territory_cells t
         LEFT JOIN users u ON u.id = t.owner_user_id
         LEFT JOIN groups g ON g.id = t.owner_group_id
        WHERE t.geom && ST_MakeEnvelope($1, $2, $3, $4, 4326)
        LIMIT 8000`,
      [...env, String(rules.fadeAfterDays)]);
    const me = req.user?.id;
    const myGroup = me ? (await one(`SELECT group_id FROM users WHERE id = $1`, [me]))?.group_id : null;
    return {
      mode: 'cells',
      cells: rows.map((r) => ({
        h3: r.h3,
        ownerUserId: r.owner_user_id,
        ownerGroupId: r.owner_group_id,
        ownerName: r.empire_name ?? null,
        username: r.username ?? null,
        groupName: r.group_name ?? null,
        color: b.groups === 'true' && r.group_color ? r.group_color : r.user_color ?? '#888888',
        groupColor: r.group_color ?? null,
        visitCount: r.visit_count,
        state: r.fading ? 'fading' : 'active',
        relation: r.owner_user_id === me ? 'mine' : myGroup && r.owner_group_id === myGroup ? 'group' : 'other',
        polygon: cellPolygon(r.h3).map(([lng, lat]) => [round(lng), round(lat)]),
      })),
    };
  });

  app.get('/territory/cell/:h3', async (req) => {
    const { h3 } = parse(z.object({ h3: z.string().regex(/^[0-9a-f]{15}$/) }), req.params);
    const r = await one(
      `SELECT t.*, u.username, u.empire_name, u.color, u.avatar_url, g.name AS group_name, g.color AS group_color
         FROM territory_cells t LEFT JOIN users u ON u.id = t.owner_user_id LEFT JOIN groups g ON g.id = t.owner_group_id
        WHERE t.h3 = $1`, [h3]);
    if (!r) return { h3, claimed: false, polygon: cellPolygon(h3) };
    return {
      h3, claimed: true, polygon: cellPolygon(h3),
      owner: r.owner_user_id ? { id: r.owner_user_id, username: r.username, empireName: r.empire_name, color: r.color, avatarUrl: r.avatar_url } : null,
      group: r.owner_group_id ? { id: r.owner_group_id, name: r.group_name, color: r.group_color } : null,
      claimedAt: r.claimed_at, lastOwnerActivityAt: r.last_owner_activity_at, visitCount: r.visit_count,
      contributionTotal: Number(r.contribution_total),
    };
  });

  /** Most-visited territories — where walkers actually go. */
  app.get('/territory/popular', async (req) => {
    const b = parse(z.object({ cityId: z.string().optional(), limit: z.coerce.number().int().min(1).max(50).default(20) }), req.query);
    const rows = await q(
      `SELECT t.h3, t.visit_count, t.contribution_total, u.id AS owner_id, u.username, u.empire_name, u.color,
              ST_Y(ST_Centroid(t.geom)) AS lat, ST_X(ST_Centroid(t.geom)) AS lng
         FROM territory_cells t LEFT JOIN users u ON u.id = t.owner_user_id
        WHERE ($1::text IS NULL OR t.city_id = $1) AND t.visit_count > 0
        ORDER BY t.visit_count DESC LIMIT $2`, [b.cityId ?? null, b.limit]);
    return rows;
  });

  /** Summary of someone's empire, including the bounding box to fly the map to. */
  app.get('/empires/:userId', async (req) => {
    const { userId: id } = parse(z.object({ userId: uuid }), req.params);
    const u = await one(`SELECT id, username, empire_name, color, avatar_url, level, cells_owned, contribution_points, profile_public FROM users WHERE id = $1`, [id]);
    if (!u || (!u.profile_public && req.user?.id !== id)) throw notFound('Empire not found');
    const ext = await one(
      `SELECT ST_XMin(e) AS min_lng, ST_YMin(e) AS min_lat, ST_XMax(e) AS max_lng, ST_YMax(e) AS max_lat
         FROM (SELECT ST_Extent(geom) AS e FROM territory_cells WHERE owner_user_id = $1) x`, [id]);
    const lvl = EMPIRE_LEVELS[u.level - 1];
    return {
      userId: u.id, username: u.username, empireName: u.empire_name, color: u.color, avatarUrl: u.avatar_url,
      level: u.level, levelTitle: lvl.title, cellsOwned: u.cells_owned, areaM2: Math.round(u.cells_owned * CELL_AREA_M2),
      contributionPoints: Number(u.contribution_points),
      bbox: ext?.min_lng != null ? [ext.min_lng, ext.min_lat, ext.max_lng, ext.max_lat] : null,
    };
  });

  /**
   * Nearby players and public groups. Uses coarse ~5 km² hexes only; returns no coordinates,
   * so precise live locations are never exposed.
   */
  app.get('/nearby', async (req) => {
    const me = userId(req);
    const b = parse(z.object({ lat: z.coerce.number().min(-90).max(90), lng: z.coerce.number().min(-180).max(180) }), req.query);
    const center = presenceCell(b);
    const ring = gridDisk(center, 1);
    const players = await q(
      `SELECT id, username, empire_name, avatar_url, color, level, cells_owned, group_id
         FROM users
        WHERE presence_h3 = ANY($1) AND show_on_nearby AND profile_public AND banned_at IS NULL
          AND presence_at > now() - interval '45 minutes' AND id <> $2
        ORDER BY presence_at DESC LIMIT 50`, [ring, me]);
    const groups = await q(
      `SELECT g.id, g.name, g.logo_url, g.color, g.cells_owned, g.total_distance_m,
              (SELECT COUNT(*) FROM group_members m WHERE m.group_id = g.id)::int AS members, g.max_members
         FROM groups g WHERE g.is_public AND g.home_h3 = ANY($1) ORDER BY g.cells_owned DESC LIMIT 30`,
      [gridDisk(center, 2)]);
    return {
      approxRadiusKm: 4,
      players: players.map((p) => ({
        id: p.id, username: p.username, empireName: p.empire_name, avatarUrl: p.avatar_url, color: p.color,
        level: p.level, levelTitle: EMPIRE_LEVELS[p.level - 1].title, cellsOwned: p.cells_owned, groupId: p.group_id,
      })),
      groups,
    };
  });

  app.get('/landmarks', async (req) => {
    const b = parse(z.object({ bbox: z.string().regex(/^-?[\d.]+,-?[\d.]+,-?[\d.]+,-?[\d.]+$/) }), req.query);
    const [a, c, d, e] = b.bbox.split(',').map(Number);
    const me = req.user?.id ?? null;
    return q(
      `SELECT l.id, l.name, l.description, l.radius_m, l.bonus_xp,
              ST_Y(l.location::geometry) AS lat, ST_X(l.location::geometry) AS lng,
              EXISTS (SELECT 1 FROM landmark_visits v WHERE v.landmark_id = l.id AND v.user_id = $5) AS visited
         FROM landmarks l WHERE l.active AND l.location::geometry && ST_MakeEnvelope($1, $2, $3, $4, 4326)`,
      [a, c, d, e, me]);
  });

  app.get('/cities', async () =>
    q(`SELECT id, name, country, ST_Y(center::geometry) AS lat, ST_X(center::geometry) AS lng FROM cities ORDER BY name`));
}
