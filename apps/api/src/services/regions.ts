import type { PoolClient } from 'pg';
import { one, pool } from '../db';

export interface RegionPath {
  countryId: string | null;
  stateId: string | null;
  districtId: string | null;
}

/** Which district/state/country a coordinate falls in (null outside imported regions). */
export async function regionsForPoint(lat: number, lng: number, db: Pick<PoolClient, 'query'> = pool): Promise<RegionPath> {
  const r = await one<{ district_id: string; state_id: string }>(
    `SELECT d.id AS district_id, d.parent_id AS state_id FROM regions d
      WHERE d.level = 'district' AND ST_Contains(d.geom, ST_SetSRID(ST_MakePoint($2, $1), 4326)) LIMIT 1`,
    [lat, lng], db);
  if (r) return { countryId: 'in', stateId: r.state_id, districtId: r.district_id };
  const s = await one<{ id: string }>(
    `SELECT id FROM regions WHERE level = 'state' AND ST_Contains(geom, ST_SetSRID(ST_MakePoint($2, $1), 4326)) LIMIT 1`,
    [lat, lng], db);
  return { countryId: s ? 'in' : null, stateId: s?.id ?? null, districtId: null };
}
