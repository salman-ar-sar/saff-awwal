import { CalculationMethod } from 'adhan';
import type { AdhanEvent, CalcSettings } from '../types';
import { zone } from '../zone';
import { METHODS, calculate, settingsFor, suggestMethod, toMinute } from '.';

const base: CalcSettings = {
  method: 'custom', fajrAngle: 18, isha: { mode: 'angle', angle: 17 }, asr: 'standard', highLatitude: 'middle_of_night', polar: 'aqrab_balad',
};
const min = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)) + (t.endsWith('+1') ? 1440 : 0);
const EVENTS: AdhanEvent[] = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'];

/**
 * Independent reference times, fetched 2026-12-25. None of them came from adhan.
 * Sunrise, noon and sunset: US Naval Observatory, aa.usno.navy.mil/api/rstt/oneday.
 * Fajr, Asr and Isha: api.aladhan.com method 99 (PHP code descended from PrayTimes.org, a separate implementation),
 * except Makkah Isha, which is the USNO sunset plus 90 minutes, and London Asr. There AlAdhan says 16:33, but solving
 * the shadow angle with the NOAA solar equations gives 16:34:25, so that is used. adhan gives 16:35:17 because it takes
 * the sun's declination at 00:00 UTC, which near an equinox makes Asr up to about a minute late.
 */
const angles = (fajrAngle: number, isha: number) => ({ fajrAngle, isha: { mode: 'angle', angle: isha } as const });
const REFERENCE: [string, string, number, number, string, Partial<CalcSettings>, string[]][] = [
  ['Kozhikode', '2026-12-25', 11.2588, 75.7804, 'Asia/Kolkata', angles(18, 18), ['05:27', '06:43', '12:27', '15:44', '18:11', '19:27']],
  ['Makkah', '2026-07-15', 21.4225, 39.8262, 'Asia/Riyadh', { fajrAngle: 18.5, isha: { mode: 'interval', minutes: 90 } }, ['04:21', '05:47', '12:27', '15:41', '19:06', '20:36']],
  ['Singapore', '2026-03-21', 1.3521, 103.8198, 'Asia/Singapore', angles(20, 18), ['05:52', '07:09', '13:12', '16:13', '19:15', '20:24']],
  ['Sydney, summer time', '2026-01-10', -33.8688, 151.2093, 'Australia/Sydney', {}, ['04:13', '05:55', '13:03', '16:48', '20:10', '21:45']],
  ['Cape Town, Hanafi Asr', '2026-10-05', -33.9249, 18.4241, 'Africa/Johannesburg', { asr: 'hanafi' }, ['04:53', '06:18', '12:35', '17:04', '18:52', '20:12']],
  ['London, clocks go forward', '2026-03-29', 51.5074, -0.1278, 'Europe/London', {}, ['04:46', '06:43', '13:05', '16:34', '19:29', '21:19']],
  ['New York, clocks go back', '2026-11-01', 40.7128, -74.006, 'America/New_York', { ...angles(15, 15), asr: 'hanafi' }, ['05:10', '06:26', '11:40', '15:11', '16:52', '18:09']],
  ['Apia, across the date line', '2026-06-21', -13.8333, -171.7667, 'Pacific/Apia', {}, ['05:33', '06:50', '12:29', '15:43', '18:08', '19:20']],
  ['Oslo June, middle of night', '2026-06-21', 59.9139, 10.7522, 'Europe/Oslo', {}, ['01:19', '03:54', '13:19', '18:00', '22:44', '01:19+1']],
  ['Oslo June, seventh of night', '2026-06-21', 59.9139, 10.7522, 'Europe/Oslo', { highLatitude: 'seventh_of_night' }, ['03:10', '03:54', '13:19', '18:00', '22:44', '23:28']],
  ['Oslo June, twilight angle', '2026-06-21', 59.9139, 10.7522, 'Europe/Oslo', { highLatitude: 'twilight_angle' }, ['02:21', '03:54', '13:19', '18:00', '22:44', '00:12+1']],
];

test.each(REFERENCE)('%s is within a minute of independent sources', (_n, date, lat, lon, tz, s, expected) => {
  const { wall } = calculate({ date, lat, lon, tz, settings: { ...base, ...s } });
  const off = EVENTS.map((e, i) => [e, wall[e]! - min(expected[i]!)]).filter(([, d]) => Math.abs(d as number) > 1);
  expect(off).toEqual([]);
});

test('Reykjavik: Maghrib after midnight belongs to the date it ends', () => {
  // USNO 2026-06-21: rise 02:55, noon 13:30; the sunset that follows is 00:04 on the 22nd.
  const { wall } = calculate({ date: '2026-06-21', lat: 64.1466, lon: -21.9426, tz: 'Atlantic/Reykjavik', settings: base });
  expect(Math.abs(wall.sunrise! - min('02:55'))).toBeLessThanOrEqual(1);
  expect(Math.abs(wall.maghrib! - min('00:04+1'))).toBeLessThanOrEqual(1);
});

describe('the date line', () => {
  test.each([
    ['Apia', -13.83, -171.77, 'Pacific/Apia'], ['Tongatapu', -21.14, -175.2, 'Pacific/Tongatapu'],
    ['Kiritimati', 1.87, -157.43, 'Pacific/Kiritimati'], ['Suva', -18.14, 178.44, 'Pacific/Fiji'],
    ['Auckland', -36.85, 174.76, 'Pacific/Auckland'], ['Attu', 52.9, 172.9, 'America/Adak'], ['Honolulu', 21.3, -157.86, 'Pacific/Honolulu'],
  ])('%s: the whole day lands on the requested date, all year', (_n, lat, lon, tz) => {
    for (let i = 0; i < 365; i += 7) {
      const { wall } = calculate({ date: zone.addDays('2026-01-01', i), lat, lon, tz, settings: base });
      expect(wall.dhuhr! >= 660 && wall.dhuhr! < 960).toBe(true);
      EVENTS.slice(1).forEach((e, k) => expect(wall[e]!).toBeGreaterThan(wall[EVENTS[k]!]!));
    }
  });
});

test('identical to the second whatever timezone this process runs in', () => {
  // A recorded value, so running the suite under different TZ values proves the device zone has no effect.
  // The times themselves are checked against outside sources above.
  const iso = (date: string, lat: number, lon: number, tz: string, s: Partial<CalcSettings> = {}) =>
    Object.values(calculate({ date, lat, lon, tz, settings: { ...base, ...s } }).instants).map((t) => new Date(t!).toISOString().slice(5, 19));
  expect({
  kozhikode: iso('2026-12-25', 11.2588, 75.7804, 'Asia/Kolkata'),
  newYorkSpring: iso('2026-03-08', 40.7128, -74.006, 'America/New_York'),
  apiaNewYear: iso('2026-12-31', -13.8333, -171.7667, 'Pacific/Apia'),
  tromsoYaum: iso('2026-06-21', 69.6492, 18.9553, 'Europe/Oslo', { polar: 'aqrab_yaum' })
}).toMatchInlineSnapshot(`
{
  "apiaNewYear": [
    "12-30T15:42:21",
    "12-30T17:01:45",
    "12-30T23:29:47",
    "12-31T02:55:29",
    "12-31T05:57:47",
    "12-31T07:12:25",
  ],
  "kozhikode": [
    "12-24T23:57:04",
    "12-25T01:12:45",
    "12-25T06:56:49",
    "12-25T10:14:19",
    "12-25T12:40:54",
    "12-25T13:52:13",
  ],
  "newYorkSpring": [
    "03-08T09:48:03",
    "03-08T11:18:52",
    "03-08T17:06:43",
    "03-08T20:22:51",
    "03-08T22:55:13",
    "03-09T00:20:54",
  ],
  "tromsoYaum": [
    "06-20T22:19:11",
    "06-20T23:04:51",
    "06-21T10:50:44",
    "06-21T15:36:59",
    "06-21T21:57:38",
    "06-21T22:43:18",
  ],
}
`);
});

describe('Tromso', () => {
  const at = (date: string, polar: CalcSettings['polar']) =>
    calculate({ date, lat: 69.6492, lon: 18.9553, tz: 'Europe/Oslo', settings: { ...base, polar } });

  test('unresolved leaves holes under the midnight sun and in the polar night', () => {
    const summer = at('2026-06-21', 'unresolved');
    expect(summer.wall).toMatchObject({ fajr: null, sunrise: null, maghrib: null, isha: null });
    expect(summer.instants.sunrise).toBeNull();
    expect(summer.wall.dhuhr).not.toBeNull();
    const winter = at('2026-12-21', 'unresolved');
    expect(winter.wall).toMatchObject({ sunrise: null, asr: null, maghrib: null });
    expect(winter.wall.dhuhr).not.toBeNull();
  });
  test('unresolved keeps Asr under the midnight sun, when there is a shadow', () => {
    const { dhuhr, asr } = at('2026-06-21', 'unresolved').wall;
    expect(asr!).toBeGreaterThan(dhuhr!);
  });
  test.each(['aqrab_balad', 'aqrab_yaum'] as const)('%s always gives an ordered day, without Asr only near the polar night', (polar) => {
    for (let i = 0; i < 365; i++) {
      const date = zone.addDays('2026-01-01', i);
      const { instants } = at(date, polar);
      const missing = EVENTS.filter((e) => instants[e] === null);
      const nearPolarNight = date >= '2026-11-10' || date <= '2026-01-31';
      expect([date, missing.filter((e) => e !== 'asr' || !nearPolarNight)]).toEqual([date, []]);
      const times = EVENTS.map((e) => instants[e]).filter((t) => t !== null);
      times.slice(1).forEach((t, k) => expect(t).toBeGreaterThan(times[k]!));
    }
  });
});

test('just before clocks go back, the wall time stays beside its instant', () => {
  // Isha at 02:59:49 summer time. Rounded up it is 02:00 winter time, which reads as an hour early.
  const { wall, instants } = calculate({ date: '2026-10-25', lat: 78, lon: 40, tz: 'Europe/Oslo', settings: { ...base, polar: 'unresolved' } });
  const crossing = EVENTS.filter((e) => instants[e] !== null && Math.abs(instants[e] - Date.UTC(2026, 9, 25, 1)) < 30_000);
  expect(crossing).toHaveLength(1);
  const e = crossing[0]!;
  expect(wall[e]).toBe(179);
  expect(Math.abs(zone.toInstant('2026-10-25', wall[e]!, 'Europe/Oslo') - instants[e]!)).toBeLessThan(60_000);
});

describe('near the poles', () => {
  test.each([-90, -89.99, -89, -88, -85, -80, 85, 88, 89, 89.99, 90])('latitude %d: every time given is in order and near noon', (lat) => {
    for (const polar of ['aqrab_balad', 'aqrab_yaum', 'unresolved'] as const) {
      for (let i = 0; i < 365; i += 3) {
        const date = zone.addDays('2026-01-01', i);
        const { instants, wall } = calculate({ date, lat, lon: 0, tz: 'UTC', settings: { ...base, polar } });
        const given = EVENTS.filter((e) => instants[e] !== null);
        given.slice(1).forEach((e, k) => expect([date, polar, e, instants[e]! > instants[given[k]!]!]).toEqual([date, polar, e, true]));
        for (const e of given) expect(Math.abs(instants[e]! - instants.dhuhr!)).toBeLessThan(18 * 3_600_000);
        expect(EVENTS.every((e) => (wall[e] === null) === (instants[e] === null))).toBe(true);
      }
    }
  });
});

describe('when the sun does not reach the angle', () => {
  const on = (date: string, lat: number, lon: number, tz: string, s: Partial<CalcSettings> = {}) =>
    calculate({ date, lat, lon, tz, settings: { ...base, ...s } }).sunTooHigh;
  test.each<[string, string[], string[]]>([
    ['London in June', on('2026-06-21', 51.5, -0.12, 'Europe/London'), ['fajr', 'isha']],
    ['London in December', on('2026-12-25', 51.5, -0.12, 'Europe/London'), []],
    ['London in June at 12 degrees', on('2026-06-21', 51.5, -0.12, 'Europe/London', { fajrAngle: 12 }), ['isha']],
    ['Isha by interval has no angle', on('2026-06-21', 51.5, -0.12, 'Europe/London', { isha: { mode: 'interval', minutes: 90 } }), ['fajr']],
    ['another rule changes nothing', on('2026-06-21', 51.5, -0.12, 'Europe/London', { highLatitude: 'seventh_of_night' }), ['fajr', 'isha']],
    ['Moonsighting Committee', on('2026-06-21', 51.5, -0.12, 'Europe/London', { method: 'moonsighting_committee' }), ['fajr', 'isha']],
    ['Kerala', on('2026-06-21', 11.26, 75.78, 'Asia/Kolkata'), []],
    ['Tromso midnight sun', on('2026-06-21', 69.65, 18.96, 'Europe/Oslo'), ['fajr', 'isha']],
  ])('%s', (_n, got, expected) => expect(got).toEqual(expected));
});

describe('settings', () => {
  const day = { date: '2026-12-25', lat: 11.2588, lon: 75.7804, tz: 'Asia/Kolkata' };
  test('methods match the library', () => {
    expect(METHODS).toHaveLength(Object.keys(CalculationMethod).length);
    for (const m of METHODS.filter((x) => x.id !== 'custom')) {
      const p = CalculationMethod[m.adhanName as keyof typeof CalculationMethod]();
      expect([m.id, m.fajrAngle, m.isha, m.maghribAngle ?? 0]).toEqual([
        m.id, p.fajrAngle, p.ishaInterval ? { mode: 'interval', minutes: p.ishaInterval } : { mode: 'angle', angle: p.ishaAngle }, p.maghribAngle,
      ]);
      expect({ fajr: 0, sunrise: 0, dhuhr: 0, asr: 0, maghrib: 0, isha: 0, ...m.minutes }).toEqual(p.methodAdjustments);
    }
  });
  test('chosen angles win over the method, whose own minutes still apply', () => {
    const plain = calculate({ ...day, settings: base }).instants;
    const mwl = settingsFor('muslim_world_league', { asr: 'standard', highLatitude: 'middle_of_night', polar: 'aqrab_balad' });
    const result = calculate({ ...day, settings: { ...mwl, fajrAngle: 15 } }).instants;
    expect(result.dhuhr! - plain.dhuhr!).toBe(60_000);
    expect(result.isha).toBe(plain.isha);
    expect(result.fajr!).toBeGreaterThan(plain.fajr! + 10 * 60_000);
  });
  test('an Isha interval is counted from sunset exactly', () => {
    const { instants } = calculate({ ...day, settings: { ...base, isha: { mode: 'interval', minutes: 90 } } });
    expect(instants.isha! - instants.maghrib!).toBe(90 * 60_000);
  });
  test('Singapore always rounds up to the next minute, except into a repeated hour', () => {
    const input = { date: '2024-01-01', lat: 1.3521, lon: 103.8198, tz: 'Asia/Singapore' };
    const { instants, wall } = calculate({ ...input, settings: settingsFor('singapore', { asr: 'standard', highLatitude: 'middle_of_night', polar: 'unresolved' }) });
    for (const e of EVENTS) expect(wall[e]).toBe(Math.ceil((instants[e]! - Date.UTC(2023, 11, 31, 16)) / 60_000));
    const minute = Date.UTC(2024, 0, 1, 5);
    const at = (ms: number, method: string) => toMinute('2024-01-01', minute + ms, 'Asia/Singapore', method).instant - minute;
    expect([0, 1, 29_999, 59_999].map((ms) => at(ms, 'singapore'))).toEqual([0, 60_000, 60_000, 60_000]);
    expect([0, 1, 29_999, 59_999].map((ms) => at(ms, 'karachi'))).toEqual([0, 0, 0, 60_000]);
    const change = Date.UTC(2026, 9, 25, 1); // London, 02:00 becomes 01:00
    expect(toMinute('2026-10-25', change - 1000, 'Europe/London', 'singapore')).toEqual({ at: 119, instant: change - 60_000 });
  });

  test('minutes are rounded once, to the nearest', () => {
    const { instants, wall } = calculate({ ...day, settings: base });
    for (const e of EVENTS) {
      const shown = zone.toInstant(day.date, wall[e]!, day.tz);
      expect(Math.abs(shown - instants[e]!)).toBeLessThanOrEqual(30_000);
    }
    expect(EVENTS.some((e) => instants[e]! % 60_000 !== 0)).toBe(true);
  });
  test.each<[string, Partial<CalcSettings>]>([
    ['unknown method', { method: 'nope' }], ['zero interval', { isha: { mode: 'interval', minutes: 0 } }],
    ['missing angle', { fajrAngle: NaN }], ['zero Isha angle', { isha: { mode: 'angle', angle: 0 } }],
    ['unknown Isha mode', { isha: { mode: 'x', angle: 17 } as never }], ['missing Isha', { isha: undefined as never }],
    ['unknown Asr', { asr: 'x' as never }], ['missing Asr', { asr: undefined as never }], ['inherited name as a rule', { polar: 'toString' as never }],
    ['unknown polar rule', { polar: 'x' as never }], ['unknown high-latitude rule', { highLatitude: 'x' as never }],
  ])('%s throws', (_n, s) => expect(() => calculate({ ...day, settings: { ...base, ...s } })).toThrow(RangeError));
  test('impossible places and unknown zones throw', () => {
    expect(() => calculate({ ...day, lat: 91, settings: base })).toThrow(RangeError);
    expect(() => calculate({ ...day, lon: NaN, settings: base })).toThrow(RangeError);
    expect(() => calculate({ ...day, tz: 'Mars/Olympus', settings: base })).toThrow(/Unknown/);
  });
  test('a suggestion says whether it knows the country', () => {
    expect(suggestMethod('sa')).toEqual({ suggestion: 'umm_al_qura', basis: 'country' });
    expect(suggestMethod('FR')).toEqual({ suggestion: 'muslim_world_league', basis: 'general' });
    expect(suggestMethod(null).basis).toBe('general');
  });
});
