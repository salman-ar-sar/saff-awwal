import { CalculationParameters, Coordinates, HighLatitudeRule, Madhab, PolarCircleResolution, PrayerTimes, Rounding } from 'adhan';
import type { AdhanEvent, CalcSettings, EpochMs, ServiceDate, WallMinutes } from '../types';
import { zone } from '../zone/zone';
import { methodById } from './methods';

export { METHODS, methodById, settingsFor, suggestMethod } from './methods';
export type { Method, MethodId } from './methods';

export interface CalcInput { date: ServiceDate; lat: number; lon: number; tz: string; settings: CalcSettings }
export interface CalcResult {
  /** Not rounded to the minute. Null where the sun gives no time: mostly polar 'unresolved', and Asr near the polar night. */
  instants: Record<AdhanEvent, EpochMs | null>;
  /**
   * Rounded once: to the nearest minute, or up for Singapore, or down where rounding up would cross a clock change.
   * Can be below 0: far north, Fajr may fall before midnight.
   */
  wall: Record<AdhanEvent, WallMinutes | null>;
  /**
   * Events whose sun angle is not reached that night, so any time above comes from the high-latitude rule or, for a
   * Maghrib angle, from sunset. Usually Fajr and Isha in a northern summer.
   */
  sunTooHigh: AdhanEvent[];
}

const EVENTS: readonly AdhanEvent[] = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'];
const ASR = { standard: Madhab.Shafi, hanafi: Madhab.Hanafi } as const;
const HIGH_LATITUDE = {
  middle_of_night: HighLatitudeRule.MiddleOfTheNight,
  seventh_of_night: HighLatitudeRule.SeventhOfTheNight,
  twilight_angle: HighLatitudeRule.TwilightAngle,
} as const;
const POLAR = {
  aqrab_balad: PolarCircleResolution.AqrabBalad,
  aqrab_yaum: PolarCircleResolution.AqrabYaum,
  unresolved: PolarCircleResolution.Unresolved,
} as const;

function within(name: string, value: number, low: number, high: number): number {
  if (!Number.isFinite(value) || value < low || value > high) throw new RangeError(`${name} out of range: ${value}`);
  return value;
}

/** Own keys only: a damaged value such as "toString" must not find something on the prototype. */
function rule<T>(name: string, table: Readonly<Record<string, T>>, key: unknown): T {
  const found = typeof key === 'string' && Object.hasOwn(table, key) ? table[key] : undefined;
  if (found === undefined) throw new RangeError(`Unknown ${name}: ${String(key)}`);
  return found;
}

/** Stored settings can be damaged. Anything unknown throws: adhan would quietly read it as something else. */
function parameters(s: CalcSettings): CalculationParameters {
  const method = methodById(s.method);
  const fajr = within('Fajr angle', s.fajrAngle, 1, 30);
  const isha = s.isha as CalcSettings['isha'] | null | undefined;
  if (isha?.mode !== 'angle' && isha?.mode !== 'interval') throw new RangeError(`Unknown Isha mode: ${String((isha as { mode?: unknown } | null | undefined)?.mode)}`);
  // adhan reads an interval of 0 as "use the angle", so a missing value would quietly become sunset.
  const ishaAngle = isha.mode === 'angle' ? within('Isha angle', isha.angle, 1, 30) : 0;
  const ishaMinutes = isha.mode === 'interval' ? within('Isha interval', isha.minutes, 1, 300) : 0;
  const p = new CalculationParameters(method.adhanName as CalculationParameters['method'], fajr, ishaAngle, ishaMinutes, method.maghribAngle ?? 0);
  p.methodAdjustments = { fajr: 0, sunrise: 0, dhuhr: 0, asr: 0, maghrib: 0, isha: 0, ...method.minutes };
  p.madhab = rule('Asr rule', ASR, s.asr);
  p.highLatitudeRule = rule('high-latitude rule', HIGH_LATITUDE, s.highLatitude);
  p.polarCircleResolution = rule('polar rule', POLAR, s.polar);
  p.rounding = Rounding.None;
  return p;
}

/**
 * adhan takes a Date but reads only its year, month and day, in the DEVICE's timezone. Local noon gives it the
 * intended calendar date on any device.
 */
function deviceNoon(date: ServiceDate): Date {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  for (const day of [d, d + 1]) { // it also reads the following day
    const local = new Date(y, m - 1, day, 12);
    const wanted = new Date(Date.UTC(y, m - 1, day));
    // Only where the device's zone once skipped a whole date, such as Samoa's 2011-12-30.
    if (local.getDate() !== wanted.getUTCDate()) throw new RangeError(`This device's timezone has no ${date}`);
  }
  return new Date(y, m - 1, d, 12);
}

/** Near enough (half a degree) to tell a polar night from a midnight sun. */
function sunIsUpAtNoon(date: ServiceDate, lat: number): boolean {
  const day = (Date.parse(date) - Date.UTC(Number(date.slice(0, 4)), 0, 1)) / 86_400_000;
  const declination = -23.44 * Math.cos((2 * Math.PI * (day + 10)) / 365.25);
  return Math.abs(lat - declination) < 90;
}

/** The angles alone, with every fallback switched off. What comes back invalid is what the sun does not reach. */
function anglesNotReached(where: Coordinates, day: Date, p: CalculationParameters): AdhanEvent[] {
  const reached = (fajrAngle: number, eveningAngle: number) => {
    const bare = new CalculationParameters('Other', fajrAngle, eveningAngle);
    bare.nightPortions = () => ({ fajr: NaN, isha: NaN });
    bare.polarCircleResolution = PolarCircleResolution.Unresolved;
    bare.rounding = Rounding.None;
    const { fajr, isha } = new PrayerTimes(where, day, bare);
    return { morning: !Number.isNaN(fajr.getTime()), evening: !Number.isNaN(isha.getTime()) };
  };
  const out: AdhanEvent[] = [];
  const main = reached(p.fajrAngle, p.ishaAngle || p.fajrAngle);
  if (!main.morning) out.push('fajr');
  if (p.maghribAngle && !reached(p.fajrAngle, p.maghribAngle).evening) out.push('maghrib');
  if (!p.ishaInterval && !main.evening) out.push('isha');
  return out;
}

const HALF_DAY = 13 * 3_600_000; // every sun time is within half a day of noon; polar rules can add about half an hour

/**
 * Close to the poles adhan can return times out of order or days away. Each side of noon stands or falls together:
 * when two times contradict each other there is no telling which one is wrong.
 */
function trusted(t: Record<AdhanEvent, number>, ishaExtra: number): Record<AdhanEvent, number> {
  const out = { ...t };
  const check = (side: readonly AdhanEvent[], sign: 1 | -1) => {
    let last = 0;
    for (const e of side) {
      if (Number.isNaN(t[e])) continue;
      const fromNoon = (t[e] - t.dhuhr) * sign;
      if (fromNoon > last && fromNoon <= HALF_DAY + (e === 'isha' ? ishaExtra : 0)) last = fromNoon;
      else return side.forEach((x) => (out[x] = NaN));
    }
  };
  check(['sunrise', 'fajr'], -1);
  check(['asr', 'maghrib', 'isha'], 1);
  return out;
}

/**
 * The minute to show for an exact moment: the nearest one, or for Singapore always the next (MUIS publishes it so).
 * Rounding up into a repeated hour would read as an hour earlier, so that rounds down.
 */
export function toMinute(date: ServiceDate, instant: EpochMs, tz: string, method: string): { at: WallMinutes; instant: EpochMs } {
  const down = Math.floor(instant / 60_000) * 60_000;
  const rounded = (method === 'singapore' ? Math.ceil(instant / 60_000) : Math.round(instant / 60_000)) * 60_000;
  const [low, high] = [zone.toWall(date, down, tz), zone.toWall(date, rounded, tz)];
  return high >= low ? { at: high, instant: rounded } : { at: low, instant: down };
}

/** Only the exact moments, for fitting: it runs hundreds of times, and asking for clock times is most of the cost. */
export function calculateInstants(input: CalcInput): CalcResult['instants'] {
  return solve(input).instants;
}

export function calculate(input: CalcInput): CalcResult {
  const { date, tz, settings } = input;
  const { instants, where, params, solarDate } = solve(input);
  const wall = {} as CalcResult['wall'];
  for (const e of EVENTS) {
    const t = instants[e];
    wall[e] = t === null ? null : toMinute(date, t, tz, settings.method).at;
  }
  return { instants, wall, sunTooHigh: anglesNotReached(where, deviceNoon(solarDate), params) };
}

function solve({ date, lat, lon, tz, settings }: CalcInput) {
  const where = new Coordinates(within('Latitude', lat, -90, 90), within('Longitude', lon, -180, 180));
  const params = parameters(settings);
  const run = (utcDate: ServiceDate) => new PrayerTimes(where, deviceNoon(utcDate), params);

  // adhan answers for a UTC date. Across the date line (Samoa, Tonga, Kiribati) that noon is on another local date.
  let solarDate = date;
  let times = run(date);
  const daysOff = Math.floor(zone.toWall(date, times.dhuhr.getTime(), tz) / 1440);
  if (daysOff !== 0) {
    solarDate = zone.addDays(date, -daysOff);
    times = run(solarDate);
  }

  // Asr is a shadow length. With the sun on or below the horizon at noon there is no shadow, and adhan returns
  // stray values, some before noon or after sunset. Those are not prayer times.
  const [noon, asr, sunset] = [times.dhuhr.getTime(), times.asr.getTime(), times.maghrib.getTime()];
  const asrIsReal = asr > noon && (Number.isNaN(sunset) ? sunIsUpAtNoon(date, lat) : asr < sunset);

  const raw = {} as Record<AdhanEvent, number>;
  for (const e of EVENTS) raw[e] = e === 'asr' && !asrIsReal ? NaN : times[e].getTime();
  const kept = trusted(raw, params.ishaInterval * 60_000);

  const instants = {} as CalcResult['instants'];
  for (const e of EVENTS) instants[e] = Number.isNaN(kept[e]) ? null : kept[e];
  return { instants, where, params, solarDate };
}
