import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { pool, q } from '../db';

/**
 * Imports India's states and districts for regional leaderboards.
 *
 *   npm run import:regions -- --bundled          (uses data/india-regions.geojson.gz from this repo)
 *   npm run import:regions -- <INDIA_STATES.geojson> <INDIA_DISTRICTS.geojson>
 *
 * Source used in development: github.com/datta07/INDIAN-SHAPEFILES (MIT), files INDIA/INDIA_STATES.geojson
 * and INDIA/INDIA_DISTRICTS.geojson (CRS84 lon/lat). Geometries are repaired and simplified (~50 m)
 * on import, which is plenty for deciding which district a walk started in.
 * Region ids: 'in' (country), 'in-<LGD state code>' (state), 'in-<state code>-<district slug>' (district).
 * Re-running the import updates existing regions in place.
 */

const title = (s: string) => s.toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase()).replace(/\bAnd\b/g, 'and');
const slug = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const SIMPLIFY = 0.0005;

async function upsert(id: string, level: string, name: string, parent: string | null, code: string | null, geojson: string) {
  await q(
    `INSERT INTO regions (id, level, name, parent_id, code, geom)
     VALUES ($1, $2, $3, $4, $5, ST_Multi(ST_CollectionExtract(ST_MakeValid(ST_SimplifyPreserveTopology(
             ST_SetSRID(ST_Force2D(ST_GeomFromGeoJSON($6)), 4326), ${SIMPLIFY})), 3)))
     ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, parent_id = EXCLUDED.parent_id, code = EXCLUDED.code, geom = EXCLUDED.geom`,
    [id, level, name, parent, code, geojson]);
}

async function importBundled() {
  const file = [path.resolve(__dirname, '../../../../data/india-regions.geojson.gz'), path.resolve(process.cwd(), 'data/india-regions.geojson.gz')]
    .find((f) => fs.existsSync(f));
  if (!file) throw new Error('data/india-regions.geojson.gz not found');
  const fc = JSON.parse(zlib.gunzipSync(fs.readFileSync(file)).toString('utf8'));
  await q(`INSERT INTO regions (id, level, name) VALUES ('in', 'country', 'India') ON CONFLICT (id) DO NOTHING`);
  const feats = fc.features as any[];
  for (const level of ['state', 'district']) {
    for (const f of feats.filter((x) => x.properties.level === level)) {
      const p = f.properties;
      await upsert(p.id, level, p.name, p.parent_id, p.code, JSON.stringify(f.geometry));
    }
  }
  console.log(`regions: ${feats.length}`);
}

async function main() {
  if (process.argv.includes('--if-empty')) {
    const n = await q<{ n: number }>(`SELECT count(*)::int AS n FROM regions WHERE level = 'district'`);
    if (n[0].n > 0) { console.log(`regions already imported (${n[0].n} districts)`); await pool.end(); return; }
  }
  if (process.argv.includes('--bundled')) {
    await importBundled();
    return finish();
  }
  const [statesFile, districtsFile] = process.argv.slice(2);
  if (!statesFile || !districtsFile) throw new Error('usage: import-regions <states.geojson> <districts.geojson>');

  await q(`INSERT INTO regions (id, level, name) VALUES ('in', 'country', 'India') ON CONFLICT (id) DO NOTHING`);

  const states = JSON.parse(fs.readFileSync(statesFile, 'utf8')).features as any[];
  for (const f of states) {
    const p = f.properties;
    const code = String(p.State_LGD ?? p.STCODE11).padStart(2, '0');
    await upsert(`in-${code}`, 'state', p.STNAME_SH ?? title(p.STNAME), 'in', code, JSON.stringify(f.geometry));
  }
  console.log(`states: ${states.length}`);

  const districts = JSON.parse(fs.readFileSync(districtsFile, 'utf8')).features as any[];
  let n = 0;
  const seen = new Set<string>();
  for (const f of districts) {
    const p = f.properties;
    if (!f.geometry || !p.district) continue;
    let stateId: string | null = p.statecode ? `in-${String(p.statecode).padStart(2, '0')}` : null;
    if (stateId && !(await q(`SELECT 1 FROM regions WHERE id = $1`, [stateId])).length) stateId = null;
    if (!stateId) {
      // Some records lack a state code; place them by where their centre falls.
      const r = await q<{ id: string }>(
        `SELECT id FROM regions WHERE level = 'state'
           AND ST_Contains(geom, ST_PointOnSurface(ST_MakeValid(ST_SetSRID(ST_Force2D(ST_GeomFromGeoJSON($1)), 4326)))) LIMIT 1`,
        [JSON.stringify(f.geometry)]);
      stateId = r[0]?.id ?? null;
    }
    if (!stateId) continue;
    let id = `${stateId}-${slug(p.district)}`;
    for (let i = 2; seen.has(id); i++) id = `${stateId}-${slug(p.district)}-${i}`;
    seen.add(id);
    await upsert(id, 'district', title(p.district), stateId, p.dist_code ?? null, JSON.stringify(f.geometry));
    n++;
  }
  console.log(`districts: ${n}`);
  await finish();
}

async function finish() {
  await q(`UPDATE regions SET geom = (SELECT ST_Multi(ST_CollectionExtract(ST_MakeValid(ST_SimplifyPreserveTopology(ST_Union(geom), 0.005)), 3))
                                     FROM regions WHERE level = 'state') WHERE id = 'in'`);
  await q(`UPDATE regions SET centroid = ST_PointOnSurface(geom)::geography WHERE geom IS NOT NULL`);
  // Backfill existing data.
  await q(`UPDATE coin_spots s SET district_id = r.id FROM regions r WHERE r.level = 'district' AND ST_Contains(r.geom, s.location::geometry)`);
  await q(`UPDATE territory_cells t SET district_id = r.id FROM regions r WHERE t.district_id IS NULL AND r.level = 'district' AND ST_Contains(r.geom, ST_Centroid(t.geom))`);
  await pool.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
