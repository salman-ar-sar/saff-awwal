// Great-circle direction and distance to the Kaaba, on a sphere.
export const KAABA = { latitude: 21.4225, longitude: 39.8262 } as const;

const DEG = Math.PI / 180;
const EARTH_KM = 6371.0088;
/** Closer than this to the Kaaba, or to the point opposite it, there is no one direction to give. */
const SPECIAL_KM = 0.5;

/** Any angle as 0 up to 360. */
export const normalizeDegrees = (angle: number): number => ((angle % 360) + 360) % 360;

export function distanceKm(latitude: number, longitude: number): number {
  const a = latitude * DEG;
  const b = KAABA.latitude * DEG;
  const h = Math.sin((b - a) / 2) ** 2 + Math.cos(a) * Math.cos(b) * Math.sin(((KAABA.longitude - longitude) * DEG) / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** 'kaaba': you are there, face it. 'antipode': you are opposite it, every direction leads there. */
export function specialPoint(latitude: number, longitude: number): 'kaaba' | 'antipode' | null {
  const km = distanceKm(latitude, longitude);
  if (km < SPECIAL_KM) return 'kaaba';
  return Math.PI * EARTH_KM - km < SPECIAL_KM ? 'antipode' : null;
}

/** Degrees clockwise from TRUE north, or null at a special point. */
export function qiblaBearing(latitude: number, longitude: number): number | null {
  if (specialPoint(latitude, longitude)) return null;
  const a = latitude * DEG;
  const b = KAABA.latitude * DEG;
  const d = (KAABA.longitude - longitude) * DEG;
  const y = Math.sin(d) * Math.cos(b);
  const x = Math.cos(a) * Math.sin(b) - Math.sin(a) * Math.cos(b) * Math.cos(d);
  return normalizeDegrees(Math.atan2(y, x) / DEG);
}
