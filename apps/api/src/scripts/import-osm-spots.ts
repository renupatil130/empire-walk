import { pool, q } from '../db';
import { overpassQuery, parseOverpass, thinSpots } from '../services/osm';

/**
 * Generate coin spots at public places from OpenStreetMap for an area.
 *
 *   npm run import:spots -- --bbox 18.42,73.74,18.64,73.99          (south,west,north,east)
 *   npm run import:spots -- --district in-27-pune
 *
 * Uses the public Overpass API by default (OVERPASS_URL to override). Please respect its usage
 * policy: import a district at a time, not the whole country in one go. Re-running is safe.
 */
async function main() {
  const args = process.argv.slice(2);
  const get = (k: string) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
  let bbox: [number, number, number, number];
  const district = get('--district');
  if (district) {
    const r = await q(`SELECT ST_YMin(geom) s, ST_XMin(geom) w, ST_YMax(geom) n, ST_XMax(geom) e FROM regions WHERE id = $1`, [district]);
    if (!r.length) throw new Error(`unknown region ${district}`);
    bbox = [r[0].s, r[0].w, r[0].n, r[0].e];
  } else {
    const b = get('--bbox')?.split(',').map(Number);
    if (!b || b.length !== 4 || b.some(Number.isNaN)) throw new Error('pass --bbox south,west,north,east or --district <region id>');
    bbox = b as [number, number, number, number];
  }
  const url = process.env.OVERPASS_URL ?? 'https://overpass-api.de/api/interpreter';
  const res = await fetch(url, { method: 'POST', body: new URLSearchParams({ data: overpassQuery(bbox) }), headers: { 'User-Agent': 'EmpireWalk/0.2 coin-spot importer' } });
  if (!res.ok) throw new Error(`Overpass error ${res.status}`);
  const spots = thinSpots(parseOverpass(await res.json()));
  let added = 0;
  for (const s of spots) {
    const r = await q(
      `INSERT INTO coin_spots (name, location, radius_m, source, source_ref, category, district_id)
       SELECT $1, ST_SetSRID(ST_MakePoint($3, $2), 4326)::geography, 40, 'osm', $4, $5,
              (SELECT id FROM regions WHERE level = 'district' AND ST_Contains(geom, ST_SetSRID(ST_MakePoint($3, $2), 4326)) LIMIT 1)
        WHERE NOT EXISTS (SELECT 1 FROM restricted_zones z WHERE ST_Intersects(z.geom, ST_SetSRID(ST_MakePoint($3, $2), 4326)))
       ON CONFLICT (source_ref) DO NOTHING RETURNING id`,
      [s.name, s.lat, s.lng, s.ref, s.category]);
    added += r.length;
  }
  console.log(`found ${spots.length} public places, added ${added} new coin spots`);
  await pool.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
