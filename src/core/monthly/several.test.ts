import { calculate, settingsFor } from '../calc';
import type { MonthlyField, ServiceDate } from '../types';
import { blocksOf, guessColumns, monthsBySun, parse, type PageText } from './index';
import sample from './fixtures/several/chandrika.json';

const page = (tokens: (string | number)[][]): PageText => ({
  width: sample.width, height: sample.height,
  tokens: tokens.map(([text, confidence, ...q]) => ({ text: text as string, confidence: confidence as number, quad: [0, 2, 4, 6].map((i) => ({ x: (q[i] as number) / 1e4, y: (q[i + 1] as number) / 1e4 })) })),
});
const whole = page(sample.tokens);
/** The bottom table alone, as when the photo is cropped to it. */
const cropped = page(sample.tokens.filter((t) => (t[3] as number) > 3750));
const ORDER: MonthlyField[] = ['dhuhr', 'asr', 'maghrib', 'isha', 'fajr', 'sunrise'];
const truth = (month: string) => new Map(sample.truth.filter((r) => r.startsWith(month)).flatMap((line) => {
  const [, days, ...times] = line.split(' ') as [string, string, ...string[]];
  const [from, to] = days.split('-').map(Number) as [number, number];
  const minutes = times.map((x, i) => { const [h, m] = x.split('.').map(Number) as [number, number]; return h * 60 + m + (i > 0 && i < 4 ? 720 : 0); });
  return Array.from({ length: to - from + 1 }, (_, n) => [`2026-${month}-${String(from + n).padStart(2, '0')}`, minutes] as const);
}));
const columnsOf = (p: PageText) => Object.fromEntries(guessColumns([p], '2026-12-25').columns.map((c) => [c.key, c.meaning]));
const mistakes = (scan: ReturnType<typeof parse>, want: Map<string, number[]>) => {
  const wrong: string[] = [];
  let right = 0;
  for (const row of scan.rows) ORDER.forEach((f, i) => {
    const at = row.cells[f]?.at ?? null, printed = want.get(row.date ?? '')?.[i];
    if (at === printed) right++;
    else if (at !== null) wrong.push(`${row.date} ${f} ${at}, not ${printed}`);
  });
  return { right, wrong, of: want.size * 6 };
};
const palakkad = { lat: 10.7867, lon: 76.6548, tz: 'Asia/Kolkata' };
const sunFrom = (place: typeof palakkad) => (date: ServiceDate, event: 'sunrise' | 'dhuhr' | 'maghrib') => calculate({ date, ...place, settings: settingsFor('karachi', { asr: 'standard', highLatitude: 'middle_of_night', polar: 'unresolved' }) }).wall[event];
const YEAR = Array.from({ length: 12 }, (_, i) => `2026-${String(i + 1).padStart(2, '0')}`);

test('a calendar that starts at Dhuhr has its columns named', () => {
  expect(Object.values(columnsOf(whole))).toEqual(ORDER);
  expect(Object.values(columnsOf(cropped))).toEqual(ORDER);
});

test('three months under one another are three blocks, from the top', () => {
  expect(blocksOf([whole]).map((b) => [b.from, b.to])).toEqual([[13, 31], [1, 30], [1, 31]]);
  expect(blocksOf([cropped])).toEqual([]);
});

test('each block is read as its own month', () => {
  const [october, november, december] = blocksOf([whole]).map((b) => b.key) as [string, string, string];
  const scan = parse([whole], '2026-12', columnsOf(whole), { [october]: '2026-10', [november]: '2026-11', [december]: '2026-12' });
  const got = mistakes(scan, new Map([...truth('10'), ...truth('11'), ...truth('12')]));
  expect(got.wrong).toEqual([]);
  expect(got.right).toBeGreaterThan(got.of * 0.95);
  expect(scan.issues).toEqual([]);
});

test('blocks left out give no days, and one month alone is whole', () => {
  const [october, november, december] = blocksOf([whole]).map((b) => b.key) as [string, string, string];
  const scan = parse([whole], '2026-12', columnsOf(whole), { [october]: null, [november]: null, [december]: '2026-12' });
  expect(scan.rows).toHaveLength(31);
  expect(mistakes(scan, truth('12'))).toMatchObject({ right: 186, wrong: [] });
  expect(mistakes(parse([cropped], '2026-12', columnsOf(cropped)), truth('12'))).toMatchObject({ right: 186, wrong: [] });
});

test('the sun tells the months apart, also for a masjid in another town', () => {
  const vadakara = { lat: 11.598, lon: 75.581, tz: 'Asia/Kolkata' };
  for (const place of [palakkad, vadakara]) expect(monthsBySun([whole], sunFrom(place), YEAR)).toEqual(['2026-10', '2026-11', '2026-12']);
  expect(monthsBySun([cropped], sunFrom(palakkad), YEAR)).toEqual(['2026-12']);
  const longer = [...YEAR.slice(9), ...YEAR.map((m) => m.replace('2026', '2027'))];
  expect(monthsBySun([whole], sunFrom(palakkad), longer)).toEqual(['2026-10', '2026-11', '2026-12']);
  // Some way off, December alone looks much like January: better no answer than a wrong one.
  expect(monthsBySun([cropped], sunFrom(vadakara), YEAR)).toBeNull();
  // Nothing is claimed for a masjid in another part of the world.
  for (const p of [whole, cropped]) expect(monthsBySun([p], sunFrom({ lat: 53.8, lon: -1.55, tz: 'Europe/London' }), YEAR)).toBeNull();
});
