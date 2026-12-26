import type { EpochMs, ServiceDate, WallMinutes, Zone } from '../types';
import { LEGACY_NAMES, ZONE_NAMES } from './names';

const MINUTE = 60_000;
const DAY = 86_400_000;
const DAY_MIN = 1440;

export class UnknownZoneError extends Error {
  constructor(tz: unknown) {
    super(`Unknown or unsupported timezone: ${String(tz)}`);
    this.name = 'UnknownZoneError';
  }
}

// ---- Dates: plain calendar arithmetic, no timezone involved ----

/** UTC midnight of a calendar date. Throws on anything that is not a real YYYY-MM-DD date. */
function dateToUtc(date: ServiceDate): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const utc = m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : NaN;
  if (Number.isNaN(utc) || utcToDate(utc) !== date) throw new RangeError(`Not a calendar date: ${date}`);
  return utc;
}
function utcToDate(utc: number): ServiceDate {
  return new Date(utc).toISOString().slice(0, 10);
}
export function dateFields(date: ServiceDate): { year: number; month: number; day: number; weekday: number } {
  const d = new Date(dateToUtc(date));
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate(), weekday: d.getUTCDay() };
}

// ---- Offsets: the only place that asks the OS about a timezone ----

const formatters = new Map<string, Intl.DateTimeFormat>();
const UTC_NAME = /^(Etc\/)?(UTC|UCT|GMT|GMT[+-]?0|Zulu|Universal|Greenwich)$/i;
let warmedUp = false;

function tryFormatter(tz: string): Intl.DateTimeFormat | null {
  if (!warmedUp) {
    // iOS Hermes can throw RangeError for every timeZone until the default formatter has been used once.
    new Intl.DateTimeFormat().resolvedOptions();
    warmedUp = true;
  }
  try {
    const f = new Intl.DateTimeFormat('en-US', {
      timeZone: tz, hourCycle: 'h23',
      year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
    });
    // An engine that swaps an unknown zone for UTC must not get away with it.
    const used = f.resolvedOptions().timeZone;
    return used && UTC_NAME.test(used) && !UTC_NAME.test(tz) ? null : f;
  } catch {
    return null;
  }
}

function formatterFor(tz: string): Intl.DateTimeFormat {
  const cached = formatters.get(tz);
  if (cached) return cached;
  // Undefined or '' would mean the device zone, and "+05:30" is not a place. Neither is a masjid's timezone.
  if (typeof tz !== 'string' || !/^[A-Za-z]/.test(tz)) throw new UnknownZoneError(tz);
  // Engines disagree on renamed zones (Asia/Calcutta, Asia/Kolkata). Both names are the same place.
  const other = LEGACY_NAMES[tz] ?? Object.keys(LEGACY_NAMES).find((old) => LEGACY_NAMES[old] === tz);
  const f = tryFormatter(tz) ?? (other ? tryFormatter(other) : null);
  if (!f) throw new UnknownZoneError(tz);
  formatters.set(tz, f);
  return f;
}

/** What a clock in the zone shows, written as if it were UTC. */
function localAsUtc(instant: EpochMs, tz: string): number {
  if (!Number.isFinite(instant)) throw new RangeError(`Not an instant: ${instant}`);
  const text = formatterFor(tz).format(new Date(instant));
  // Read digits rather than formatToParts, which has been unreliable on iOS Hermes.
  // en-US order: month, day, year, hour, minute, second.
  const [mo, d, y, h, mi, s] = (text.match(/\d+/g) ?? []).map(Number);
  if (mo === undefined || d === undefined || y === undefined || h === undefined || mi === undefined || s === undefined) {
    throw new Error(`Unreadable date text for ${tz}: ${text}`);
  }
  // iOS can force 12-hour text on us, and some engines print midnight as 24.
  const hour = /[AP]M/i.test(text) ? (h % 12) + (/PM/i.test(text) ? 12 : 0) : h % 24;
  return Date.UTC(y, mo - 1, d, hour, mi, s);
}

function offsetMs(instant: EpochMs, tz: string): number {
  const offset = localAsUtc(instant, tz) - Math.floor(instant / 1000) * 1000;
  if (Math.abs(offset) > 16 * 60 * MINUTE) throw new Error(`Impossible offset for ${tz}: ${offset / MINUTE} min`);
  return offset;
}

/** Minutes the zone is ahead of UTC at that instant. */
export function offsetMinutes(instant: EpochMs, tz: string): number {
  return offsetMs(instant, tz) / MINUTE;
}

export function isValid(tz: string): boolean {
  try {
    formatterFor(tz);
    return true;
  } catch {
    return false;
  }
}

/** True when both names mean the same timezone, old spellings included. False if either is unknown (null). */
export function sameZone(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false;
  const current = (tz: string) => (UTC_NAME.test(tz) ? 'UTC' : (LEGACY_NAMES[tz] ?? tz));
  return current(a) === current(b);
}

/**
 * Zone names for a picker, modern spellings, sorted. Where the engine cannot list its own zones (Hermes)
 * this is the full bundled list, so check the chosen name with isValid before saving it.
 */
export function listZones(): string[] {
  const listed = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : [];
  if (listed.length === 0) return [...ZONE_NAMES];
  const supported = new Set(listed.map((n) => LEGACY_NAMES[n] ?? n));
  return ZONE_NAMES.filter((n) => supported.has(n) || isValid(n));
}

// ---- Zone ----

export const zone: Zone = {
  today(tz, now) {
    return utcToDate(localAsUtc(now, tz));
  },

  addDays(date, days) {
    if (!Number.isInteger(days)) throw new RangeError(`Not a whole number of days: ${days}`);
    return utcToDate(dateToUtc(date) + days * DAY);
  },

  toInstant(date, at, tz) {
    // Beyond the next date is a caller bug, such as passing an instant. Negative is the previous date's clock.
    if (!Number.isInteger(at) || at < -DAY_MIN || at >= 2 * DAY_MIN) throw new RangeError(`Not wall minutes: ${at}`);
    const local = dateToUtc(date) + at * MINUTE;
    // A day either side is always on the far side of any clock change that could affect this time.
    const before = offsetMs(local - DAY, tz);
    const after = offsetMs(local + DAY, tz);
    const fits = [before, after].filter((o) => offsetMs(local - o, tz) === o).map((o) => local - o);
    // Two fits: the clock shows this time twice, take the first. None: it was skipped, move forward by the gap.
    return fits.length > 0 ? Math.min(...fits) : local - before;
  },

  toWall(date, instant, tz): WallMinutes {
    return Math.floor((localAsUtc(instant, tz) - dateToUtc(date)) / MINUTE);
  },

  isFriday(date) {
    return dateFields(date).weekday === 5;
  },
};
