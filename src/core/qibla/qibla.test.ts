/// <reference types="jest" />
import {
  aligned, decimalYear, declination, declinationAt, distanceKm, KAABA, qiblaBearing, signedTurn, smoothHeading, specialPoint,
} from '.';
import { TEST_VALUES } from './wmm2025.testValues';

const DEG = Math.PI / 180;

/** The same bearing by a different route: the Kaaba's direction vector projected on the local north and east. */
function byVectors(lat: number, lon: number): number {
  const vector = (a: number, o: number) => [Math.cos(a * DEG) * Math.cos(o * DEG), Math.cos(a * DEG) * Math.sin(o * DEG), Math.sin(a * DEG)];
  const k = vector(KAABA.latitude, KAABA.longitude);
  const dot = (v: number[]) => v.reduce((sum, x, i) => sum + x * k[i]!, 0);
  const north = [-Math.sin(lat * DEG) * Math.cos(lon * DEG), -Math.sin(lat * DEG) * Math.sin(lon * DEG), Math.cos(lat * DEG)];
  const east = [-Math.sin(lon * DEG), Math.cos(lon * DEG), 0];
  return (Math.atan2(dot(east), dot(north)) / DEG + 360) % 360;
}

describe('bearing', () => {
  it.each([
    ['London', 51.5074, -0.1278, 118.99],
    ['New York', 40.7128, -74.006, 58.48],
    ['Jakarta', -6.2088, 106.8456, 295.15],
    ['Sydney', -33.8688, 151.2093, 277.5],
  ])('%s', (_name, lat, lon, expected) => {
    expect(qiblaBearing(lat, lon)!).toBeCloseTo(byVectors(lat, lon), 8);
    expect(Math.abs(qiblaBearing(lat, lon)! - expected)).toBeLessThan(0.05);
  });

  it('agrees with the vector method all over the world', () => {
    for (let lat = -85; lat <= 85; lat += 17) {
      for (let lon = -180; lon <= 180; lon += 23) {
        expect(Math.abs(signedTurn(qiblaBearing(lat, lon)!, byVectors(lat, lon)))).toBeLessThan(1e-8);
      }
    }
  });

  it('gives no direction at the Kaaba or opposite it', () => {
    const opposite = [-KAABA.latitude, KAABA.longitude - 180] as const;
    expect(specialPoint(KAABA.latitude, KAABA.longitude)).toBe('kaaba');
    expect(qiblaBearing(KAABA.latitude, KAABA.longitude)).toBeNull();
    expect(specialPoint(...opposite)).toBe('antipode');
    expect(qiblaBearing(...opposite)).toBeNull();
    expect(specialPoint(21.43, 39.8262)).toBeNull();
    expect(distanceKm(KAABA.latitude, KAABA.longitude)).toBe(0);
    expect(distanceKm(...opposite)).toBeCloseTo(20015.1, 0);
    expect(distanceKm(51.5074, -0.1278)).toBeCloseTo(4794, -1);
  });
});

describe('declination', () => {
  it("matches every one of NOAA's test values to their two decimals", () => {
    expect(TEST_VALUES).toHaveLength(100);
    for (const [year, km, lat, lon, expected] of TEST_VALUES) {
      expect(Math.abs(signedTurn(declinationAt(lat, lon, year, km).degrees, expected))).toBeLessThanOrEqual(0.0051);
    }
  });

  it('flags dates the model does not cover', () => {
    expect(declinationAt(10, 76, 2025).outOfDate).toBe(false);
    expect(declinationAt(10, 76, 2030).outOfDate).toBe(false);
    expect(declinationAt(10, 76, 2024.99).outOfDate).toBe(true);
    expect(declinationAt(10, 76, 2030.01).outOfDate).toBe(true);
    expect(declination(10, 76, Date.UTC(2026, 6, 2, 12))).toEqual(declinationAt(10, 76, 2026.5));
    expect(decimalYear(Date.UTC(2028, 0, 1))).toBe(2028);
  });

  it('stays finite at the poles and warns near a magnetic one', () => {
    expect(Number.isFinite(declinationAt(90, 0, 2026).degrees)).toBe(true);
    expect(Number.isFinite(declinationAt(-90, 0, 2026).degrees)).toBe(true);
    expect(declinationAt(86, 140, 2026).compassUnreliable).toBe(true);
    expect(declinationAt(10, 76, 2026).compassUnreliable).toBe(false);
  });
});

describe('headings', () => {
  it('turns the short way round', () => {
    expect(signedTurn(359, 1)).toBe(2);
    expect(signedTurn(1, 359)).toBe(-2);
    expect(signedTurn(0, 180)).toBe(-180);
    expect(signedTurn(720, 90)).toBe(90);
  });

  it('is aligned within the tolerance, across north too', () => {
    expect(aligned(358, 1)).toBe(true);
    expect(aligned(1, 358)).toBe(true);
    expect(aligned(357, 1)).toBe(false);
    expect(aligned(100, 103)).toBe(true);
    expect(aligned(100, 103.1)).toBe(false);
    expect(aligned(100, 108, 10)).toBe(true);
  });

  it('smooths across north without swinging through south', () => {
    expect(smoothHeading(null, -10)).toBe(350);
    expect(smoothHeading(350, 10, 0.5)).toBe(0);
    expect(smoothHeading(10, 350, 0.25)).toBe(5);
    expect(smoothHeading(5, 355, 1)).toBe(355);
  });
});
