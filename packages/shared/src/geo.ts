export interface GeoPoint {
  lat: number;
  lng: number;
}

export interface TrackPoint extends GeoPoint {
  /** Unix epoch milliseconds. */
  t: number;
  /** Horizontal accuracy in metres, if known. */
  acc?: number;
  /** Altitude in metres, if known. */
  alt?: number;
  /** Speed reported by the device in m/s, if known. */
  spd?: number;
  /** Android reports when a fix came from a mock-location provider. */
  mocked?: boolean;
}

const R = 6371008.8; // mean Earth radius (m)
const toRad = (d: number) => (d * Math.PI) / 180;

/** Great-circle distance in metres. */
export function haversine(a: GeoPoint, b: GeoPoint): number {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

export function pathDistance(points: GeoPoint[]): number {
  let d = 0;
  for (let i = 1; i < points.length; i++) d += haversine(points[i - 1], points[i]);
  return d;
}

export function isValidCoordinate(p: GeoPoint): boolean {
  return (
    Number.isFinite(p.lat) && Number.isFinite(p.lng) &&
    p.lat >= -90 && p.lat <= 90 && p.lng >= -180 && p.lng <= 180 &&
    !(p.lat === 0 && p.lng === 0)
  );
}
