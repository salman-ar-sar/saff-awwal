import type { ServiceDate, WallMinutes } from '../types';
import { isValid, offsetMinutes, zone } from './zone';

export interface Vector {
  what: string; tz: string; date: ServiceDate; at: WallMinutes;
  utc: string; // the instant, from the tz database rules, never from this code
  offset: number; // minutes ahead of UTC at that instant
  wall?: WallMinutes; // what the clock shows then, when it differs from `at` because the time was skipped
}
export interface SelfTestFailure { check: string; expected: string; actual: string }

const at = (h: number, m = 0) => h * 60 + m;

/**
 * Worked out by hand from the tz database's published rules (tzdata 2026f) and checked with zdump and Python's zoneinfo.
 * A failure on a device means its zone data or its Intl is wrong for that place.
 */
export const SELF_TEST_VECTORS: readonly Vector[] = [
  { what: 'Kolkata', tz: 'Asia/Kolkata', date: '2026-12-25', at: at(5, 30), utc: '2026-12-25T00:00:00Z', offset: 330 },
  { what: 'Kolkata midnight', tz: 'Asia/Kolkata', date: '2026-12-25', at: 0, utc: '2026-12-24T18:30:00Z', offset: 330 },
  { what: 'Kolkata after midnight', tz: 'Asia/Kolkata', date: '2026-12-31', at: at(24, 20), utc: '2026-12-31T18:50:00Z', offset: 330 },
  { what: 'Kolkata, old name', tz: 'Asia/Calcutta', date: '2026-06-01', at: at(12), utc: '2026-06-01T06:30:00Z', offset: 330 },
  { what: 'Kathmandu', tz: 'Asia/Kathmandu', date: '2026-06-01', at: at(12), utc: '2026-06-01T06:15:00Z', offset: 345 },
  { what: 'London winter midnight', tz: 'Europe/London', date: '2026-01-15', at: 0, utc: '2026-01-15T00:00:00Z', offset: 0 },
  { what: 'London before spring change', tz: 'Europe/London', date: '2026-03-29', at: at(0, 59), utc: '2026-03-29T00:59:00Z', offset: 0 },
  { what: 'London spring gap', tz: 'Europe/London', date: '2026-03-29', at: at(1, 30), utc: '2026-03-29T01:30:00Z', offset: 60, wall: at(2, 30) },
  { what: 'London after spring change', tz: 'Europe/London', date: '2026-03-29', at: at(2), utc: '2026-03-29T01:00:00Z', offset: 60 },
  { what: 'London autumn overlap', tz: 'Europe/London', date: '2026-10-25', at: at(1, 30), utc: '2026-10-25T00:30:00Z', offset: 60 },
  { what: 'London after autumn change', tz: 'Europe/London', date: '2026-10-25', at: at(2), utc: '2026-10-25T02:00:00Z', offset: 0 },
  { what: 'New York spring gap', tz: 'America/New_York', date: '2026-03-08', at: at(2, 30), utc: '2026-03-08T07:30:00Z', offset: -240, wall: at(3, 30) },
  { what: 'New York autumn overlap', tz: 'America/New_York', date: '2026-11-01', at: at(1, 30), utc: '2026-11-01T05:30:00Z', offset: -240 },
  { what: 'New York evening', tz: 'America/New_York', date: '2026-11-01', at: at(20), utc: '2026-11-02T01:00:00Z', offset: -300 },
  { what: 'Cairo midnight gap', tz: 'Africa/Cairo', date: '2026-04-24', at: at(0, 30), utc: '2026-04-23T22:30:00Z', offset: 180, wall: at(1, 30) },
  { what: 'Cairo midnight gap, previous date', tz: 'Africa/Cairo', date: '2026-04-23', at: at(24, 30), utc: '2026-04-23T22:30:00Z', offset: 180, wall: at(25, 30) },
  { what: 'Cairo overlap', tz: 'Africa/Cairo', date: '2026-10-29', at: at(23, 30), utc: '2026-10-29T20:30:00Z', offset: 180 },
  { what: 'Havana midnight gap', tz: 'America/Havana', date: '2026-03-08', at: at(0, 30), utc: '2026-03-08T05:30:00Z', offset: -240, wall: at(1, 30) },
  { what: 'Havana midnight overlap', tz: 'America/Havana', date: '2025-11-01', at: at(24, 30), utc: '2025-11-02T04:30:00Z', offset: -240 },
  { what: 'Lord Howe 30-minute gap', tz: 'Australia/Lord_Howe', date: '2026-10-04', at: at(2, 15), utc: '2026-10-03T15:45:00Z', offset: 660, wall: at(2, 45) },
  { what: 'Lord Howe 30-minute overlap', tz: 'Australia/Lord_Howe', date: '2026-04-05', at: at(1, 45), utc: '2026-04-04T14:45:00Z', offset: 660 },
  { what: 'Apia', tz: 'Pacific/Apia', date: '2026-06-21', at: at(12, 29), utc: '2026-06-20T23:29:00Z', offset: 780 },
  { what: 'Apia, date that never happened', tz: 'Pacific/Apia', date: '2011-12-30', at: at(12), utc: '2011-12-30T22:00:00Z', offset: 840, wall: at(36) },
];

const MUST_BE_REJECTED = ['Mars/Olympus', 'Asia/Nowhere', '', '+05:30'];

/** Run on a real device. An empty list means this engine's timezone support can be trusted. */
export function selfTest(): SelfTestFailure[] {
  const failures: SelfTestFailure[] = [];
  const check = (name: string, expected: string | number, run: () => string | number) => {
    let actual: string | number;
    try {
      actual = run();
    } catch (e) {
      actual = `threw ${String(e)}`;
    }
    if (actual !== expected) failures.push({ check: name, expected: String(expected), actual: String(actual) });
  };
  for (const v of SELF_TEST_VECTORS) {
    const instant = Date.parse(v.utc);
    const wall = v.wall ?? v.at;
    check(`${v.what}: toInstant`, new Date(instant).toISOString(), () => new Date(zone.toInstant(v.date, v.at, v.tz)).toISOString());
    check(`${v.what}: toWall`, wall, () => zone.toWall(v.date, instant, v.tz));
    check(`${v.what}: offset`, v.offset, () => offsetMinutes(instant, v.tz));
    check(`${v.what}: today`, zone.addDays(v.date, Math.floor(wall / 1440)), () => zone.today(v.tz, instant));
  }
  for (const tz of MUST_BE_REJECTED) check(`rejects "${tz}"`, 'false', () => String(isValid(tz)));
  return failures;
}
