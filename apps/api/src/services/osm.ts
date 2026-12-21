/**
 * Automatic coin spots from OpenStreetMap: parks, monuments, memorials, viewpoints, public squares,
 * fountains and similar places that anyone may walk to. Anything tagged as private, members-only or
 * military is skipped. Data © OpenStreetMap contributors (ODbL), attribution is shown in the app.
 */

export interface OsmSpot {
  ref: string;
  name: string;
  category: string;
  lat: number;
  lng: number;
}

const CATEGORIES: [string, string, string][] = [
  ['leisure', 'park', 'park'],
  ['leisure', 'garden', 'garden'],
  ['historic', 'monument', 'monument'],
  ['historic', 'memorial', 'memorial'],
  ['historic', 'fort', 'fort'],
  ['tourism', 'viewpoint', 'viewpoint'],
  ['tourism', 'attraction', 'attraction'],
  ['place', 'square', 'square'],
  ['amenity', 'fountain', 'fountain'],
  ['amenity', 'clock', 'clock tower'],
];

export function overpassQuery(bbox: [number, number, number, number]) {
  const [s, w, n, e] = bbox;
  const parts = CATEGORIES.map(([k, v]) => `nwr["${k}"="${v}"]["name"](${s},${w},${n},${e});`).join('\n  ');
  return `[out:json][timeout:120];\n(\n  ${parts}\n);\nout center tags;`;
}

const BLOCKED_ACCESS = new Set(['private', 'no', 'customers', 'members', 'permit', 'military']);

export function parseOverpass(json: { elements?: any[] }): OsmSpot[] {
  const out: OsmSpot[] = [];
  for (const el of json.elements ?? []) {
    const t = el.tags ?? {};
    if (!t.name) continue;
    if (BLOCKED_ACCESS.has(t.access) || t.military || t.landuse === 'military') continue;
    const lat = el.lat ?? el.center?.lat;
    const lng = el.lon ?? el.center?.lon;
    if (typeof lat !== 'number' || typeof lng !== 'number') continue;
    const cat = CATEGORIES.find(([k, v]) => t[k] === v);
    out.push({ ref: `osm:${el.type}/${el.id}`, name: String(t['name:en'] ?? t.name).slice(0, 120), category: cat?.[2] ?? 'place', lat, lng });
  }
  return out;
}

/** Keep spots at least `minGapM` apart so one park doesn't produce a cluster of spots. */
export function thinSpots(spots: OsmSpot[], minGapM = 250): OsmSpot[] {
  const kept: OsmSpot[] = [];
  const near = (a: OsmSpot, b: OsmSpot) => {
    const dLat = (a.lat - b.lat) * 111_320;
    const dLng = (a.lng - b.lng) * 111_320 * Math.cos((a.lat * Math.PI) / 180);
    return Math.hypot(dLat, dLng) < minGapM;
  };
  const priority = ['monument', 'fort', 'memorial', 'square', 'viewpoint', 'attraction', 'park', 'garden', 'fountain', 'clock tower'];
  for (const s of [...spots].sort((a, b) => priority.indexOf(a.category) - priority.indexOf(b.category))) {
    if (!kept.some((k) => near(k, s))) kept.push(s);
  }
  return kept;
}
