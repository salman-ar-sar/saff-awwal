import { parse } from '@/core/monthly';
import type { ConfirmedDay, Issue } from '@/core/types';
import type { Masjid } from '@/data/contract';

import { day } from '../testing';
import { newDraft, readDraft, type TimetableDraft } from './draft';
import { fixture } from './fixture';
import { checkDays, reviewDays, rowsBelow, sameKind, saveDayOf, typeInto, unprinted, type ReviewDay } from './review';
import { secondLook } from './second-look';

const masjid = { timezone: 'Europe/London', latitude: 51.5, longitude: -0.12, country: 'United Kingdom' } as Masjid;
const progress = { onProgress: () => undefined, cancelled: () => false };

async function start(name: string, truth?: string): Promise<TimetableDraft> {
  const f = fixture(name, truth);
  const pages = await secondLook({ pages: [{ ...f.text, digits: 'latin' }] }, f.month, f.columns, async (_p, boxes) => f.readCells(boxes), progress);
  return { ...newDraft(pages!), month: f.month, columns: f.columns, confirmed: true };
}
const review = (d: TimetableDraft) => reviewDays(parse(d.pages, d.month!, d.columns!), d);
const check = (d: TimetableDraft, history: ConfirmedDay[] = []) => checkDays(review(d).days, d.accepted, { masjid, choices: {}, history }, new Map());
const on = <T extends ReviewDay>(days: T[], date: string) => days.find((d) => d.date === date)!;
const at = (d: ReviewDay, field: string) => d.cells.find((c) => c.field === field)?.at;

let dulwich: TimetableDraft, malayalam: TimetableDraft;
beforeAll(async () => {
  dulwich = await start('dulwich.phone');
  malayalam = await start('malayalam_phone', 'malayalam');
});

it('leaves every cell that was not read empty, and says why the day cannot be saved', () => {
  const days = review(dulwich).days;
  for (const d of days) for (const c of d.cells) if (c.cell?.status !== 'read') expect(c.at).toBeUndefined();
  const unclear = on(check(dulwich), '2026-01-21');
  expect(unclear).toMatchObject({ state: 'look', cells: expect.arrayContaining([expect.objectContaining({ field: 'dhuhr', at: undefined, open: true })]) });
  expect(unclear.errors.map((i) => i.code)).toContain('missing_adhan');
  expect(saveDayOf(unclear, 'i', 'stop')).toBeNull();
});

it('marks times carried down from a line for several days', () => {
  const second = on(review(malayalam).days, '2026-12-02');
  expect(second.cells.find((c) => c.field === 'fajr')!.cell!.carried).toBe('merged');
});

it('keeps a correction where its column still means the same, moves it where it fits, and never drops it silently', () => {
  const d = on(review(dulwich).days, '2026-01-10');
  const typed = typeInto(dulwich, d, 'asrIqama', 14 * 60 + 40);
  const other = typeInto(typed, on(review(typed).days, '2026-01-10'), 'fajr', 6 * 60 + 11);
  // The Asr Iqama column turns out to be the Asr Adhan.
  const changed = { ...other, columns: { ...other.columns!, '0.5': null, '0.6': 'asr' as const } };
  const moved = review(changed);
  expect(at(on(moved.days, '2026-01-10'), 'asr')).toBe(14 * 60 + 40);
  expect(at(on(moved.days, '2026-01-10'), 'fajr')).toBe(6 * 60 + 11);
  expect(moved.homeless).toEqual([]);
  // It cannot be a Sunrise, and the Asr Iqama is now another column.
  const lost = review({ ...other, columns: { ...other.columns!, '0.6': 'sunrise' as const, '0.2': 'asrIqama' as const } });
  expect(at(on(lost.days, '2026-01-10'), 'sunrise')).not.toBe(14 * 60 + 40);
  expect(lost.homeless.map((h) => [h.typed.at, h.date])).toEqual([[14 * 60 + 40, '2026-01-10']]);
  // And it is back when the columns are.
  expect(at(on(review(other).days, '2026-01-10'), 'asrIqama')).toBe(14 * 60 + 40);
});

it('uses the latest of two corrections to one cell', () => {
  const once = typeInto(malayalam, on(review(malayalam).days, '2026-12-05'), 'asr', 900);
  const twice = typeInto(once, on(review(once).days, '2026-12-05'), 'asr', 905);
  expect(twice.typed).toHaveLength(1);
  expect(at(on(review(twice).days, '2026-12-05'), 'asr')).toBe(905);
  const emptied = typeInto(twice, on(review(twice).days, '2026-12-05'), 'asr', null);
  expect(at(on(review(emptied).days, '2026-12-05'), 'asr')).toBeUndefined();
  expect(on(check(emptied), '2026-12-05').state).toBe('look');
});

it('needs a date for every row, and only one row for each date', () => {
  const rows = review(malayalam).days;
  const moved = { ...malayalam, dates: { [on(rows, '2026-12-05').key]: '2026-12-06' } };
  const days = check(moved);
  expect(days.filter((d) => d.date === '2026-12-06').map((d) => [d.twice, d.state])).toEqual([[true, 'look'], [true, 'look']]);
  const undated = checkDays([{ ...rows[3]!, date: null, undated: true }], {}, { masjid, choices: {}, history: [] }, new Map())[0]!;
  expect(undated.state).toBe('look');
  expect(saveDayOf(undated, 'i', 'stop')).toBeNull();
  // One row out is one date free again.
  expect(check({ ...moved, out: [on(rows, '2026-12-06').key] }).filter((d) => d.date === '2026-12-06' && !d.out)[0]!.twice).toBe(false);
});

it('dates the rows below only as far as they are evenly spaced', () => {
  const rows = (ys: number[]): ReviewDay[] => ys.map((y, n) => ({
    key: `${n}`, page: 0, box: { x: 0, y, w: 1, h: 0.02 }, date: n === 0 ? '2026-01-01' : null, undated: true, cells: [], clockChange: false, out: false, saved: false,
  }));
  const pages = [{ width: 1, height: 1, tokens: [], digits: 'latin' as const }];
  expect(rowsBelow(rows([0.1, 0.12, 0.14, 0.16]), '0', pages)).toHaveLength(3);
  expect(rowsBelow(rows([0.1, 0.12, 0.14, 0.18, 0.2]), '0', pages)).toHaveLength(2);
  expect(rowsBelow(rows([0.1, 0.12]).map((d) => ({ ...d, date: null })), '0', pages)).toEqual([]);
});

it('offers an estimate only where nothing is printed, never where it was not clear', async () => {
  expect(unprinted(check(dulwich))).toEqual([]);
  const none = { ...malayalam, columns: { ...malayalam.columns!, '0.0': null } };
  expect(unprinted(check(none)).map((e) => [e.event, e.days.length])).toEqual([['fajr', 31]]);
  const filled = typeInto(none, on(review(none).days, '2026-12-01'), 'fajr', 380, true);
  expect(saveDayOf(on(check(filled), '2026-12-01'), 'i', 'stop')).toMatchObject({ estimatedAdhans: ['fajr'], source: 'monthly_scan', importId: 'i' });
});

it('compares each day with the nearest one, on the page or saved', () => {
  const d = on(review(malayalam).days, '2026-12-05');
  const odd = typeInto(malayalam, d, 'asr', at(d, 'asr')! + 60);
  const now = on(check(odd), '2026-12-05');
  expect(now.warnings.map((i) => [i.code, i.field])).toContainEqual(['jump_over_15', 'asr']);
  expect(now.state).toBe('look');
});

it('answers a warning for the whole month only when it is the same one', () => {
  const issue = (over: Partial<Issue>): Issue => ({ code: 'gap_over_90', severity: 'warn', field: 'ishaIqama', params: { minutes: 95 }, ...over });
  expect(sameKind(issue({}))).toBe(sameKind(issue({ params: { minutes: 120 } })));
  expect(sameKind(issue({}))).not.toBe(sameKind(issue({ params: { minutes: 95, from: 'maghrib' } })));
  expect(sameKind(issue({ code: 'jump_over_15' }))).toBeNull();
});

it('leaves saved days out of the checks and out of the next save', () => {
  const key = on(review(malayalam).days, '2026-12-05').key;
  const days = check({ ...malayalam, saved: [key] }, [{ ...day('2026-12-05'), estimatedAdhans: [] } as unknown as ConfirmedDay]);
  expect(on(days, '2026-12-05').state).toBe('saved');
  expect(saveDayOf(on(days, '2026-12-05'), 'i', 'stop')).toBeNull();
});

describe('a kept draft', () => {
  const again = (d: unknown) => readDraft(JSON.parse(JSON.stringify(d)), ['a.jpg']);
  it('comes back as it was', () => {
    const d = typeInto(malayalam, on(review(malayalam).days, '2026-12-05'), 'asr', 905);
    expect(again(d)).toEqual(d);
  });
  it.each<[string, (d: TimetableDraft) => unknown]>([
    ['nothing', () => null], ['another version', (d) => ({ ...d, v: 2 })], ['no pages', (d) => ({ ...d, pages: [] })],
    ['a photo missing', (d) => ({ ...d, pages: [...d.pages, ...d.pages] })], ['words damaged', (d) => ({ ...d, pages: [{ ...d.pages[0], tokens: [{ text: 1 }] }] })],
    ['a strange month', (d) => ({ ...d, month: '2026-13' })], ['a strange column', (d) => ({ ...d, columns: { '0.0': 'witr' } })],
    ['a time that is no time', (d) => ({ ...d, typed: [{ row: 'x', column: null, field: 'fajr', at: 1e9 }] })],
    ['a date that is no date', (d) => ({ ...d, dates: { x: '2026-02-31' } })],
    ['confirmed without a month', (d) => ({ ...d, month: null })],
    ['confirmed with one meaning twice', (d) => ({ ...d, columns: { '0.0': 'fajr', '0.1': 'fajr' } })],
  ])('is refused as a whole with %s', (_what, change) => {
    expect(again(change(malayalam))).toBeNull();
  });
});

it('does not read a cell twice, and stops when told to', async () => {
  const f = fixture('dulwich.phone');
  const read = jest.fn(async (_p: number, boxes: Parameters<typeof f.readCells>[0]) => f.readCells(boxes));
  const first = await secondLook({ pages: [{ ...f.text, digits: 'latin' }] }, f.month, f.columns, read, progress);
  const looked = read.mock.calls.flatMap(([, boxes]) => boxes).length;
  expect(looked).toBeGreaterThan(0);
  read.mockClear();
  await secondLook({ pages: first! }, f.month, f.columns, read, progress);
  expect(read.mock.calls.flatMap(([, boxes]) => boxes).length).toBeLessThan(looked);
  expect(await secondLook({ pages: [{ ...f.text, digits: 'latin' }] }, f.month, f.columns, read, { ...progress, cancelled: () => true })).toBeNull();
});

it('one typed time covers every day on that printed line, until a day gets its own', () => {
  const days = review(malayalam).days;
  const line = typeInto(malayalam, on(days, '2026-12-05'), 'asr', 938, false, days);
  const now = review(line).days;
  expect(['2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07'].map((d) => at(on(now, d), 'asr'))).toEqual([936, 938, 938, 937]);
  const own = typeInto(line, on(now, '2026-12-06'), 'asr', 940);
  const last = typeInto(own, on(review(own).days, '2026-12-05'), 'asr', 939, false, review(own).days);
  expect(['2026-12-05', '2026-12-06'].map((d) => at(on(review(last).days, d), 'asr'))).toEqual([939, 940]);
  expect(last.typed).toHaveLength(2);
});
