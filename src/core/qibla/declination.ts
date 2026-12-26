// Magnetic declination from the World Magnetic Model: how far magnetic north is from true north.
import type { EpochMs } from '../types';
import { WMM2025, WMM_EPOCH } from './wmm2025';

const DEG = Math.PI / 180;
const A = 6378.137; // WGS-84 semi-major axis, km
const E2 = 0.0066943799901413; // WGS-84 eccentricity squared
const RADIUS = 6371.2; // the model's reference radius, km
const DEGREE = 12;

export interface Declination {
  /** Positive is east of true north: true heading = magnetic heading + degrees. */
  degrees: number;
  /** The date is outside 2025.0 to 2030.0, so the model is not to be relied on. */
  outOfDate: boolean;
  /** So close to a magnetic pole that a compass cannot be trusted (horizontal field under 2000 nT). */
  compassUnreliable: boolean;
}

export function decimalYear(at: EpochMs): number {
  const year = new Date(at).getUTCFullYear();
  const start = Date.UTC(year, 0, 1);
  return year + (at - start) / (Date.UTC(year + 1, 0, 1) - start);
}

/** `year` is a decimal year, such as 2026.5. `heightKm` is above the WGS-84 ellipsoid. */
export function declinationAt(latitude: number, longitude: number, year: number, heightKm = 0): Declination {
  // East is undefined at the geographic poles themselves.
  const lat = Math.max(-89.9999, Math.min(89.9999, latitude)) * DEG;
  const lon = longitude * DEG;

  // Geodetic to geocentric.
  const curve = A / Math.sqrt(1 - E2 * Math.sin(lat) ** 2);
  const p = (curve + heightKm) * Math.cos(lat);
  const z = (curve * (1 - E2) + heightKm) * Math.sin(lat);
  const r = Math.hypot(p, z);
  const centric = Math.asin(z / r);

  // Schmidt semi-normalised Legendre functions of sin(latitude), and their derivatives by latitude.
  const s = Math.sin(centric);
  const c = Math.cos(centric);
  const P: number[][] = [[1]];
  const dP: number[][] = [[0]];
  for (let n = 1; n <= DEGREE; n++) {
    P[n] = [];
    dP[n] = [];
    for (let m = 0; m <= n; m++) {
      if (m === n) {
        const k = n === 1 ? 1 : Math.sqrt((2 * n - 1) / (2 * n));
        P[n]![m] = k * c * P[n - 1]![m - 1]!;
        dP[n]![m] = k * (c * dP[n - 1]![m - 1]! - s * P[n - 1]![m - 1]!);
      } else {
        const k = Math.sqrt(n * n - m * m);
        const l = Math.sqrt((n - 1) * (n - 1) - m * m) || 0;
        const older = n - 2 >= m ? P[n - 2]![m]! : 0;
        const olderD = n - 2 >= m ? dP[n - 2]![m]! : 0;
        P[n]![m] = ((2 * n - 1) * s * P[n - 1]![m]! - l * older) / k;
        dP[n]![m] = ((2 * n - 1) * (c * P[n - 1]![m]! + s * dP[n - 1]![m]!) - l * olderD) / k;
      }
    }
  }

  // Field in geocentric north, east and down.
  const years = year - WMM_EPOCH;
  let north = 0;
  let east = 0;
  let down = 0;
  for (const [n, m, g, h, dg, dh] of WMM2025 as readonly [number, number, number, number, number, number][]) {
    const gt = g + dg * years;
    const ht = h + dh * years;
    const scale = (RADIUS / r) ** (n + 2);
    const cos = Math.cos(m * lon);
    const sin = Math.sin(m * lon);
    north -= scale * (gt * cos + ht * sin) * dP[n]![m]!;
    east += (scale * m * (gt * sin - ht * cos) * P[n]![m]!) / c;
    down -= scale * (n + 1) * (gt * cos + ht * sin) * P[n]![m]!;
  }

  // Back to the ellipsoid's north. East is the same in both.
  const tilt = centric - lat;
  const trueNorth = north * Math.cos(tilt) - down * Math.sin(tilt);
  return {
    degrees: Math.atan2(east, trueNorth) / DEG,
    outOfDate: !(year >= 2025 && year <= 2030),
    compassUnreliable: Math.hypot(trueNorth, east) < 2000,
  };
}

export const declination = (latitude: number, longitude: number, at: EpochMs): Declination =>
  declinationAt(latitude, longitude, decimalYear(at));
