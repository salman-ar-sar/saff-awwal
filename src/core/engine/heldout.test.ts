import { calculateInstants, settingsFor } from '../calc';
import type { AdhanEvent, MasjidFacts } from '../types';
import { zone } from '../zone';
import { engine } from '.';
import boards from './fixtures/boards.json';
import dubai from './fixtures/dubai.json';
import london from './fixtures/london.json';
import londonAsr2 from './fixtures/london-asr2.json';
import singapore from './fixtures/singapore.json';
import waterloo from './fixtures/waterloo.json';
import { EVENTS, dayOf, factsOf, hm, type Row } from './testing';

/**
 * Real published times. Some dates are given to the engine as confirmed and it predicts all the others, which it has
 * never seen. The limits below are the results of 2026-12-25 rounded down: they guard against getting worse, and
 * London's low ones are honest. Set PRINT=1 for the whole table.
 */
interface Timetable { lat: number; lon: number; tz: string; country: string; rows: Row[] }
const TABLES: Record<string, Timetable> = { london, waterloo, dubai, singapore };

// 20 and not 21, which would always be the same weekday: Dubai's rows have no Dhuhr on Fridays.
const every20 = (n: number) => Array.from({ length: n }, (_, i) => i).filter((i) => i % 20 === 10);
const three = (n: number) => [n / 6, n / 2, (5 * n) / 6].map(Math.floor); // spread over the timetable
const fortnight = (n: number) => [0, 7, 14].map((i) => Math.floor(n / 4) + i); // all the app has soon after a masjid is added

function heldOut(t: Timetable, pick: number[], change: (row: Row) => Row = (r) => r) {
  const rows = t.rows.map(change);
  const m = factsOf({ timezone: t.tz, lat: t.lat, lon: t.lon, country: t.country, history: pick.map((i) => dayOf(rows[i]!)) });
  const fit = engine.fit(m);
  const errors = Object.fromEntries(EVENTS.map((e) => [e, [] as number[]])) as Record<AdhanEvent, number[]>;
  let quietMisses = 0; // more than 5 minutes out and not marked low
  rows.forEach((row, i) => {
    if (pick.includes(i)) return;
    const day = engine.resolve(m, fit, row[0]!);
    EVENTS.forEach((e, k) => {
      const [time, shown] = [day.adhan[e], row[k + 1]];
      if (!shown) return;
      const error = time ? time.at - hm(shown) : Infinity;
      errors[e].push(error);
      if (Math.abs(error) > 5 && time?.from.kind === 'estimate' && !time.from.low) quietMisses++;
    });
  });
  const within2 = {} as Record<AdhanEvent, number | null>;
  const worst = {} as Record<AdhanEvent, number | null>;
  for (const e of EVENTS) {
    const all = errors[e];
    within2[e] = all.length ? (100 * all.filter((x) => Math.abs(x) <= 2).length) / all.length : null;
    worst[e] = all.length ? Math.max(...all.map(Math.abs)) : null;
  }
  if (process.env.PRINT) {
    process.stdout.write(`${t.tz} from ${pick.length} dates: ${fit.settings.method} ${fit.settings.fajrAngle}/${JSON.stringify(fit.settings.isha)} ${fit.settings.asr}\n`
      + EVENTS.map((e) => `${e} ${within2[e]?.toFixed(1) ?? '-'}% (worst ${worst[e] ?? '-'})`).join(', ') + '\n');
  }
  return { within2, worst, quietMisses, fit };
}

const ALL = { fajr: 100, sunrise: 100, dhuhr: 100, asr: 100, maghrib: 100, isha: 100 };
const LIMITS: [string, (n: number) => number[], string, Partial<Record<AdhanEvent, number>>][] = [
  ['london', every20, 'a date every 20 days', { ...ALL, fajr: 95, isha: 96 }],
  ['london', three, '3 dates over the year', { ...ALL, fajr: 44, isha: 75 }],
  ['london', fortnight, '3 dates in a fortnight', { ...ALL, fajr: 33, isha: 54 }],
  ['waterloo', every20, 'a date every 20 days', ALL],
  ['waterloo', three, '3 dates over the year', ALL],
  ['waterloo', fortnight, '3 dates in a fortnight', { ...ALL, fajr: 83 }],
  ['dubai', every20, 'a date every 20 days', ALL],
  ['dubai', three, '3 dates over nine months', ALL],
  ['dubai', fortnight, '3 dates in a fortnight', ALL],
  ['singapore', every20, 'a date every 20 days', ALL],
  ['singapore', three, '3 dates over the year', ALL],
  ['singapore', fortnight, '3 dates in a fortnight', ALL],
];

test.each(LIMITS)('%s, %s', (name, pick, _label, limits) => {
  const table = TABLES[name]!;
  const { within2, quietMisses } = heldOut(table, pick(table.rows.length));
  for (const e of EVENTS) if (within2[e] !== null) expect([e, within2[e]! >= limits[e]!, within2[e]]).toEqual([e, true, within2[e]]);
  expect(quietMisses).toBe(0);
});

test('Hanafi Asr is recognised from the board: the second Asr London publishes', () => {
  const rows = new Map((london.rows as Row[]).map((r) => [r[0], r]));
  const withAsr2 = londonAsr2.rows.map(([date, asr]) => rows.get(date!)!.map((v, i) => (i === 4 ? asr! : v)));
  const { fit, within2 } = heldOut({ ...london, rows: withAsr2 }, three(withAsr2.length));
  expect(fit.settings.asr).toBe('hanafi');
  expect(within2.asr).toBe(100);
});

test.each(['waterloo', 'dubai', 'singapore'])('%s on a board that only shows 5-minute steps: never more than 6 minutes out, and marked low', (name) => {
  const step5 = (r: Row) => r.map((v, i) => {
    if (i === 0 || !v) return v;
    const at = Math.round(hm(v) / 5) * 5;
    return `${String(Math.floor(at / 60)).padStart(2, '0')}:${String(at % 60).padStart(2, '0')}`;
  });
  const table = TABLES[name]!;
  const { worst, within2, fit } = heldOut(table, every20(table.rows.length), step5);
  for (const e of EVENTS) {
    if (worst[e] === null) continue;
    expect(worst[e]).toBeLessThanOrEqual(6);
    expect(within2[e]).toBeGreaterThan(55);
    expect(fit.consistent[e]).toBe(false);
  }
});

test('two boards photographed in South India: each date predicted from the others', () => {
  // The spike's method: the location is worked out from the known dates only, then the engine does the rest.
  const settings = settingsFor('custom', { asr: 'standard', highLatitude: 'middle_of_night', polar: 'unresolved' });
  const locate = (known: Row[]): Pick<MasjidFacts, 'lat' | 'lon'> => {
    let best = { cost: Infinity, lat: 0, lon: 0 };
    for (let lat = 8; lat <= 20; lat += 0.5) {
      // Moving a degree east makes every time 4 minutes earlier, so one calculation serves the whole row.
      const at76 = known.map((r) => calculateInstants({ date: r[0]!, lat, lon: 76, tz: boards.tz, settings }));
      for (let lon = 72; lon <= 78; lon += 0.5) {
        let cost = 0;
        for (const e of ['sunrise', 'dhuhr', 'asr', 'maghrib'] as const) {
          const off = known.map((r, i) => (zone.toInstant(r[0]!, hm(r[EVENTS.indexOf(e) + 1]!), boards.tz) - at76[i]![e]!) / 60_000 + (lon - 76) * 4);
          const mean = off.reduce((a, b) => a + b, 0) / off.length;
          for (const x of off) cost += (x - mean) ** 2 + 0.05 * x * x;
        }
        if (cost < best.cost) best = { cost, lat, lon };
      }
    }
    return { lat: best.lat, lon: best.lon };
  };
  const errors: number[] = [];
  for (const rows of Object.values(boards.boards) as Row[][]) {
    for (const held of rows) {
      const known = rows.filter((r) => r !== held);
      const m = factsOf({ timezone: boards.tz, country: 'IN', ...locate(known), history: known.map((r) => dayOf(r)) });
      const { adhan } = engine.resolve(m, engine.fit(m), held[0]!);
      EVENTS.forEach((e, k) => { if (held[k + 1]) errors.push(adhan[e]!.at - hm(held[k + 1]!)); });
    }
  }
  if (process.env.PRINT) process.stdout.write(`boards: ${errors.join(' ')}\n`);
  expect(errors).toHaveLength(41);
  expect(errors.filter((x) => Math.abs(x) > 2)).toEqual([]);
});
