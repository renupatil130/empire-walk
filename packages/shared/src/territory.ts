import { cellToBoundary, cellToLatLng, gridDistance, gridPathCells, latLngToCell } from 'h3-js';
import { PRESENCE_H3_RES, TERRITORY_H3_RES } from './constants';
import type { ValidSegment } from './antiCheat';
import type { GeoPoint } from './geo';

export function cellForPoint(p: GeoPoint, res = TERRITORY_H3_RES): string {
  return latLngToCell(p.lat, p.lng, res);
}

/** Coarse cell used for privacy-preserving "nearby" features. */
export function presenceCell(p: GeoPoint): string {
  return latLngToCell(p.lat, p.lng, PRESENCE_H3_RES);
}

/**
 * Convert verified movement into the ordered, de-duplicated list of hex cells walked.
 * Gaps between sparse GPS fixes are filled with the shortest H3 grid path, but only
 * across segments that already passed speed checks.
 */
export function segmentsToCells(segments: ValidSegment[], res = TERRITORY_H3_RES): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const add = (c: string) => {
    if (!seen.has(c)) {
      seen.add(c);
      out.push(c);
    }
  };
  for (const s of segments) {
    const a = latLngToCell(s.from.lat, s.from.lng, res);
    const b = latLngToCell(s.to.lat, s.to.lng, res);
    add(a);
    if (a === b) continue;
    let filled = false;
    try {
      if (gridDistance(a, b) <= 12) {
        for (const c of gridPathCells(a, b)) add(c);
        filled = true;
      }
    } catch {
      // gridPathCells can fail across pentagons / icosahedron faces; fall back below.
    }
    if (!filled) add(b);
  }
  return out;
}

/** Polygon ring for a cell as [lng, lat] pairs (GeoJSON order), closed. */
export function cellPolygon(cell: string): [number, number][] {
  // formatAsGeoJson=true returns [lng, lat] pairs and already closes the ring.
  return cellToBoundary(cell, true) as [number, number][];
}

export function cellCenter(cell: string): GeoPoint {
  const [lat, lng] = cellToLatLng(cell);
  return { lat, lng };
}

/** WKT polygon for PostGIS inserts. */
export function cellToWkt(cell: string): string {
  const ring = cellPolygon(cell)
    .map(([lng, lat]) => `${lng} ${lat}`)
    .join(',');
  return `POLYGON((${ring}))`;
}
