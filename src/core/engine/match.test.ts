import { readFileSync } from 'node:fs';
import type { AdhanEvent, Prayer } from '../types';
import { engine, matchMethod, printedIqamas, type PrintedDay } from '.';
import dubai from './fixtures/dubai.json';
import london from './fixtures/london.json';
import singapore from './fixtures/singapore.json';
import waterloo from './fixtures/waterloo.json';
import { EVENTS, factsOf, hm, type Row } from './testing';

const PRAYERS: readonly Prayer[] = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
const printed = (row: Row): PrintedDay => ({
  date: row[0]!, iqama: {}, adhan: Object.fromEntries(EVENTS.flatMap((e, i) => (row[i + 1] ? [[e, hm(row[i + 1]!)]] : []))),
});
const TABLES = { dubai, london, singapore, waterloo } as unknown as Record<string, { lat: number; lon: number; tz: string; country: string; rows: Row[] }>;
const table = (name: string) => {
  const { lat, lon, tz, country, rows } = TABLES[name]!;
  return { facts: factsOf({ timezone: tz, lat, lon, country }), days: rows.map(printed) };
};
/** A real printed page. The place is its town, so a minute out here is a minute out in the app. */
function page(name: string, lat: number, lon: number, timezone: string, country: string) {
  const { fields, rows } = JSON.parse(readFileSync(`src/core/monthly/fixtures/${name}.truth.json`, 'utf8')) as { fields: string[]; rows: Record<string, (number | null)[]> };
  const days = Object.entries(rows).map(([date, times]): PrintedDay => {
    const at = (field: string) => times[fields.indexOf(field)] ?? undefined;
    const of = <K extends string>(keys: readonly K[], field: (k: K) => string) =>
      Object.fromEntries(keys.flatMap((k) => (at(field(k)) === undefined ? [] : [[k, at(field(k))]])));
    return { date, adhan: of(EVENTS as AdhanEvent[], (e) => e), iqama: of(PRAYERS, (p) => `${p}Iqama`) };
  });
  return { facts: factsOf({ timezone, lat, lon, country }), days };
}
const KERALA = ['malayalam', 11.1, 75.9, 'Asia/Kolkata', 'IN'] as const;

const FOUND: [Parameters<typeof page>, string, string, object | null][] = [
  [[...KERALA], 'karachi', 'standard', { fajr: 1, sunrise: 0, dhuhr: 0, asr: 1, maghrib: 1, isha: 1 }],
  [['raleigh', 35.7898, -78.6912, 'America/New_York', 'US'], 'north_america', 'standard', null],
  [['mecca', 41.75, -87.94, 'America/Chicago', 'US'], 'north_america', 'hanafi', null],
  [['rochdale', 53.6136, -2.161, 'Europe/London', 'GB'], 'moonsighting_committee', 'hanafi', null],
  [['reading', 51.4551, -0.944, 'Europe/London', 'GB'], 'moonsighting_committee', 'hanafi', null],
];
it.each(FOUND)('finds the method of a printed page: %j', (where, method, asr, minutes) => {
  const { facts, days } = page(...where);
  const found = matchMethod(facts, days);
  expect(found).toMatchObject({ method, asr, ...(minutes && { minutes }) });
});

it.each([
  ['dulwich', 51.4548, -0.0736], ['altrincham', 53.3876, -2.3489], ['oxcis', 51.7548, -1.2437], ['sutton', 51.3618, -0.1945],
] as const)('says nothing about a page that only comes near a method: %s', (name, lat, lon) => {
  const { facts, days } = page(name, lat, lon, 'Europe/London', 'GB');
  expect(matchMethod(facts, days)).toBeNull();
});

it('finds no method in any month of a timetable with its own times', () => {
  const { facts, days } = table('london');
  for (let month = 1; month <= 12; month++) expect(matchMethod(facts, days.filter((d) => Number(d.date.slice(5, 7)) === month))).toBeNull();
  // Nor from boards photographed on single days, near together or spread out.
  for (const step of [1, 4, 9]) for (let start = 0; start + 7 * step < days.length; start += 12) {
    expect(matchMethod(facts, Array.from({ length: 7 }, (_, i) => days[start + i * step]!))).toBeNull();
  }
});

it('says nothing about a calendar with the Fajr of one method and the Isha of another', () => {
  // A printed calendar, one line for every three days or so. As Karachi, Fajr would be 6 minutes late.
  const { truth } = JSON.parse(readFileSync('src/core/monthly/fixtures/several/chandrika.json', 'utf8')) as { truth: string[] };
  const at = (text: string, after: number) => Number(text.split('.')[0]) * 60 + Number(text.split('.')[1]) + after;
  const days = truth.flatMap((line): PrintedDay[] => {
    const [month, dates, dhuhr, asr, maghrib, isha, fajr, sunrise] = line.split(' ') as [string, string, string, string, string, string, string, string];
    const [from, to] = dates.split('-').map(Number) as [number, number];
    const adhan = { fajr: at(fajr, 0), sunrise: at(sunrise, 0), dhuhr: at(dhuhr, 0), asr: at(asr, 720), maghrib: at(maghrib, 720), isha: at(isha, 720) };
    return Array.from({ length: to - from + 1 }, (_, i) => ({ date: `2026-${month}-${String(from + i).padStart(2, '0')}`, adhan, iqama: {} }));
  });
  const { facts } = page(...KERALA);
  for (const month of ['10', '11', '12']) expect(matchMethod(facts, days.filter((d) => d.date.slice(5, 7) === month))).toBeNull();
});

it('needs a location, seven dates, and every prayer', () => {
  const { facts, days } = page(...KERALA);
  expect(matchMethod({ ...facts, lat: null, lon: null }, days)).toBeNull();
  expect(matchMethod(facts, days.slice(0, 6))).toBeNull();
  expect(matchMethod(facts, days.slice(0, 7))?.method).toBe('karachi');
  expect(matchMethod(facts, days.map(({ adhan: { asr: _asr, ...adhan }, ...d }) => ({ ...d, adhan })))).toBeNull();
  expect(matchMethod(facts, days.map(({ adhan: { sunrise: _sunrise, ...adhan }, ...d }) => ({ ...d, adhan })))?.method).toBe('karachi');
});

it('allows two minutes in all, never three', () => {
  const { facts, days } = page(...KERALA);
  const later = (by: number) => days.map((d) => ({ ...d, adhan: { ...d.adhan, sunrise: d.adhan.sunrise! + by } }));
  expect(matchMethod(facts, later(1))?.minutes.sunrise).toBe(1);
  expect(matchMethod(facts, later(3))).toBeNull();
});

it('is stopped by one time that does not fit', () => {
  const { facts, days } = page(...KERALA);
  expect(matchMethod(facts, days.map((d, i) => (i === 9 ? { ...d, adhan: { ...d.adhan, maghrib: d.adhan.maghrib! + 3 } } : d)))).toBeNull();
});

it('names other methods that the dates do not rule out', () => {
  const { facts, days } = table('dubai');
  const found = matchMethod(facts, days.filter((d) => d.date.startsWith('2026-12')));
  expect(found).toMatchObject({ method: 'dubai', others: ['moonsighting_committee'] });
});

it('gives the page back, and marks it as confirmed by rule', () => {
  const { facts, days } = page(...KERALA);
  const follows = matchMethod(facts, days)!;
  const m = { ...facts, follows, iqamaRules: { fajr: { kind: 'gap', minutes: 20 }, dhuhr: { kind: 'fixed', at: 780 } } } as typeof facts;
  const fit = engine.fit(m);
  const seen = { ...follows.aMinuteOff };
  for (const { date, adhan } of days) {
    const day = engine.resolve(m, fit, date);
    for (const e of EVENTS) {
      const off = Math.abs(day.adhan[e]!.at - adhan[e]!);
      expect(off).toBeLessThanOrEqual(1);
      seen[e] -= off;
      expect(day.adhan[e]!.from).toEqual({ kind: 'rule' });
    }
    expect(day.iqama).toMatchObject({ fajr: { at: day.adhan.fajr!.at + 20, from: { kind: 'rule' } }, dhuhr: { at: 780, from: { kind: 'rule' } }, asr: null });
  }
  expect(Object.values(seen)).toEqual([0, 0, 0, 0, 0, 0]);
});

it('a saved day and a one-day change still come first', () => {
  const { facts, days } = page(...KERALA);
  const adhan = days[0]!.adhan as Record<AdhanEvent, number>;
  const m = {
    ...facts, follows: matchMethod(facts, days),
    history: [{ date: '2027-01-05', source: 'manual' as const, adhan: { ...adhan, fajr: 330 }, iqama: { fajr: 350 }, estimatedAdhans: [] }],
    overrides: [{ date: '2027-01-06', field: 'fajr' as const, at: 331 }],
  };
  const on = (date: string) => engine.resolve(m, engine.fit(m), date);
  expect(on('2027-01-05').adhan.fajr).toMatchObject({ at: 330, from: { kind: 'confirmed' } });
  expect(on('2027-01-06').adhan.fajr).toMatchObject({ at: 331, from: { kind: 'override' } });
  // An Iqama without a rule still comes from a saved day, and is still an estimate.
  expect(on('2027-01-07').iqama.fajr!.from.kind).toBe('estimate');
});

it('leaves Fajr and Isha blank where the method has no answer for the night', () => {
  const facts = factsOf({ timezone: 'Europe/London', lat: 55.86, lon: -4.25, country: 'GB' });
  const on = (method: string) => {
    const m = { ...facts, follows: { method, asr: 'standard' as const, minutes: { fajr: 0, sunrise: 0, dhuhr: 0, asr: 0, maghrib: 0, isha: 0 } } };
    return engine.resolve(m, engine.fit(m), '2026-06-21').adhan;
  };
  expect(on('muslim_world_league')).toMatchObject({ fajr: null, isha: null, maghrib: { from: { kind: 'rule' } } });
  expect(on('moonsighting_committee').isha).not.toBeNull();
});

/** One month matched, the rest of the year never seen: what the user gets by following the method. */
it.each([
  ['singapore', '2024-01', 99.9], ['waterloo', '2007-01', 99], ['dubai', '2026-12', 99],
])('the rest of the year follows from one month: %s', (name, month, limit) => {
  const { facts, days } = table(name);
  const m = { ...facts, follows: matchMethod(facts, days.filter((d) => d.date.startsWith(month))) };
  expect(m.follows).not.toBeNull();
  const fit = engine.fit(m);
  const off = days.filter((d) => !d.date.startsWith(month)).flatMap((d) => {
    const day = engine.resolve(m, fit, d.date);
    return EVENTS.flatMap((e) => (d.adhan[e] === undefined ? [] : [Math.abs((day.adhan[e]?.at ?? Infinity) - d.adhan[e])]));
  });
  const share = (n: number) => (100 * off.filter((x) => x <= n).length) / off.length;
  if (process.env.PRINT) process.stdout.write(`${name}: exact ${share(0).toFixed(1)}%, 1 min ${share(1).toFixed(1)}%, 2 min ${share(2).toFixed(1)}%, worst ${Math.max(...off)}\n`);
  expect(share(2)).toBeGreaterThanOrEqual(limit);
});

describe('printed Iqamas', () => {
  it('become rules: a gap, a clock time, or the later one where the clocks changed', () => {
    const { facts, days } = page('raleigh', 35.7898, -78.6912, 'America/New_York', 'US');
    const { rules, changing, others } = printedIqamas(facts, days);
    expect(changing).toEqual([]);
    expect(rules).toEqual({
      fajr: { kind: 'gap', minutes: 20 }, dhuhr: { kind: 'fixed', at: 815 }, asr: { kind: 'fixed', at: 1050 },
      maghrib: { kind: 'gap', minutes: 10 }, isha: { kind: 'fixed', at: 1260 },
    });
    // The 17 days before the clocks changed, and Fajr on the last day.
    expect(others.filter((o) => o.target === 'asr')).toHaveLength(17);
    expect(others.filter((o) => o.target === 'isha')).toHaveLength(17);
    expect(others.filter((o) => o.target === 'fajr').map((o) => o.date)).toEqual(['2026-03-20']);
    expect(others).toHaveLength(35);
  });
  it('have no rule where they keep changing or are too few, and stay as printed', () => {
    const { facts, days } = page(...KERALA);
    const month = days.map((d, i): PrintedDay => ({
      ...d, iqama: { isha: 1200 + 5 * Math.floor(i / 7), ...(i < 3 && { asr: 960 }), ...(i % 7 === 0 && { khutbah: 760 }) },
    }));
    const { rules, changing, others } = printedIqamas(facts, month);
    expect(rules).toEqual({ khutbah: { kind: 'fixed', at: 760 } });
    expect(changing).toEqual(['asr', 'isha']);
    expect(others).toHaveLength(3 + 31);
    expect(printedIqamas(facts, days)).toEqual({ rules: {}, changing: [], others: [] });
  });
});
