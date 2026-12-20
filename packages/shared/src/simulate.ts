import type { GeoPoint, TrackPoint } from './geo';

/** Deterministic PRNG so simulated tracks are reproducible in tests and seed data. */
export function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface SimulateOptions {
  start: GeoPoint;
  /** Sequence of legs: bearing in degrees (0 = north) and length in metres. */
  legs: { bearing: number; meters: number }[];
  speedMps: number;
  /** Seconds between GPS fixes. */
  intervalS?: number;
  startTime?: number;
  seed?: number;
  /** Add realistic GPS noise / timing jitter (true for "real" tracks). */
  realistic?: boolean;
}

/** Simulate a GPS track for development seeding and tests. */
export function simulateTrack(o: SimulateOptions): TrackPoint[] {
  const rnd = mulberry32(o.seed ?? 42);
  const interval = o.intervalS ?? 3;
  const realistic = o.realistic ?? true;
  let t = o.startTime ?? Date.now() - 3600_000;
  let { lat, lng } = o.start;
  const pts: TrackPoint[] = [{ lat, lng, t, acc: realistic ? 6 + rnd() * 6 : 5 }];
  for (const leg of o.legs) {
    let remaining = leg.meters;
    const br = (leg.bearing * Math.PI) / 180;
    while (remaining > 0) {
      const dtS = realistic ? interval * (0.9 + rnd() * 0.2) : interval;
      const v = realistic ? o.speedMps * (0.85 + rnd() * 0.3) : o.speedMps;
      const step = Math.min(remaining, v * dtS);
      remaining -= step;
      lat += (step * Math.cos(br)) / 111_320;
      lng += (step * Math.sin(br)) / (111_320 * Math.cos((lat * Math.PI) / 180));
      t += Math.round(dtS * 1000);
      const nLat = realistic ? (rnd() - 0.5) * 3 / 111_320 : 0;
      const nLng = realistic ? (rnd() - 0.5) * 3 / 111_320 : 0;
      pts.push({ lat: lat + nLat, lng: lng + nLng, t, acc: realistic ? 4 + rnd() * 10 : 5 });
    }
  }
  return pts;
}
