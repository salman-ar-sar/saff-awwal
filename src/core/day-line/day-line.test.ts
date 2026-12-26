/// <reference types="jest" />
import type { ConfirmedDay } from '../types';

import { dayRows, dayScale, hourBlocks, LEAST_SCALE, TAIL } from './index';

const hm = (h: number, m: number) => h * 60 + m;
const day = (over: Partial<ConfirmedDay> = {}): ConfirmedDay => ({
  date: '2026-12-25', source: 'manual', estimatedAdhans: ['fajr'],
  adhan: { fajr: hm(5, 28), sunrise: hm(6, 44), dhuhr: hm(12, 29), asr: hm(15, 45), maghrib: hm(18, 11), isha: hm(19, 27) },
  iqama: { fajr: hm(5, 53), dhuhr: hm(12, 49), asr: hm(16, 5), maghrib: hm(18, 16), isha: hm(19, 47) },
  khutbah: hm(13, 5),
  ...over,
});
const ROW = 36;
const lay = (d: ConfirmedDay, height = 456, row = ROW) => {
  const times = dayRows(d).map((r) => r.at);
  return { times, ...dayScale(times, times.map(() => row), height) };
};
/** Rows stay in order, never closer than they need, and `at` never runs backwards. */
function sound({ times, rows, at }: ReturnType<typeof lay>, row = ROW) {
  rows.slice(1).forEach((y, i) => expect(y - rows[i]!).toBeGreaterThanOrEqual(row - 1e-6));
  let before = -Infinity;
  for (let t = times[0]! - 200; t <= times.at(-1)! + 200; t++) {
    const y = at(t);
    expect(y).toBeGreaterThanOrEqual(before);
    before = y;
  }
}

describe('rows', () => {
  it('puts Sunrise and the Khutbah in their place in the day', () => {
    expect(dayRows(day()).map((r) => r.field)).toEqual(['fajr', 'sunrise', 'dhuhr', 'khutbah', 'asr', 'maghrib', 'isha']);
    expect(dayRows(day())[0]).toEqual({ field: 'fajr', at: hm(5, 28), iqama: hm(5, 53), estimated: true });
  });
  it('leaves out the Friday times on any other day', () => {
    expect(dayRows(day({ date: '2026-12-26', jumuahSalah: hm(13, 30) })).map((r) => r.field)).toEqual(['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha']);
  });
  it('keeps a missing Iqama missing', () => {
    expect(dayRows(day({ iqama: {} })).every((r) => r.iqama === undefined)).toBe(true);
  });
});

describe('scale', () => {
  it('fills the space with a normal day, on one scale', () => {
    const s = lay(day());
    expect(s.height).toBeCloseTo(456, 3);
    sound(s);
    // Dhuhr to Asr is not pushed apart after the Khutbah, so its minutes are all the same height.
    expect(s.at(hm(15, 0)) - s.at(hm(14, 0))).toBeCloseTo(60 * s.scale, 6);
    expect(s.at(hm(10, 0)) - s.at(hm(9, 0))).toBeCloseTo(60 * s.scale, 6);
  });

  it('keeps prayers ten minutes apart as separate rows, and stretches the minutes between them', () => {
    const s = lay(day({ adhan: { ...day().adhan, asr: hm(12, 39) }, khutbah: undefined }));
    sound(s);
    expect(s.at(hm(12, 39)) - s.at(hm(12, 29))).toBeCloseTo(ROW, 6);
    expect(s.at(hm(12, 34))).toBeCloseTo((s.rows[2]! + s.rows[3]!) / 2, 6);
  });

  it('gives a Khutbah at the same minute as the Dhuhr Adhan its own row', () => {
    const s = lay(day({ khutbah: hm(12, 29) }));
    sound(s);
    expect(s.rows[3]! - s.rows[2]!).toBeCloseTo(ROW, 6);
    for (const t of [hm(12, 28), hm(12, 29), hm(12, 30)]) expect(Number.isFinite(s.at(t))).toBe(true);
  });

  it('is the same without any Iqama', () => {
    expect(lay(day({ iqama: {} })).rows).toEqual(lay(day()).rows);
  });

  it('holds the light close to the day before Fajr and after Isha', () => {
    const s = lay(day());
    expect(s.at(hm(5, 27))).toBeCloseTo(-s.scale, 6);
    expect(s.at(hm(0, 5))).toBe(-TAIL);
    expect(s.at(-300)).toBe(-TAIL);
    expect(s.at(hm(19, 28))).toBeCloseTo(s.height + s.scale, 6);
    expect(s.at(hm(23, 59))).toBe(s.height + TAIL);
  });

  it('scrolls instead of shrinking an hour below 30', () => {
    const s = lay(day(), 200);
    expect(s.scale).toBe(LEAST_SCALE);
    expect(s.height).toBeGreaterThan(200);
    sound(s);
  });

  it('gives each row its own measured height at large text', () => {
    const needs = [190, 62, 164, 62, 164, 164, 164];
    const times = dayRows(day()).map((r) => r.at);
    const s = dayScale(times, needs, 456);
    s.rows.slice(1).forEach((y, i) => expect(y - s.rows[i]!).toBeGreaterThanOrEqual(needs[i]!));
    expect(s.height).toBeGreaterThan(456);
  });

  it('reaches Isha after midnight', () => {
    const s = lay(day({ adhan: { ...day().adhan, maghrib: hm(21, 50), isha: hm(24, 20) } }));
    sound(s);
    // A long day, so it scrolls.
    expect(s.scale).toBe(LEAST_SCALE);
    expect(s.at(hm(24, 20))).toBe(s.height);
  });

  it('never breaks on odd days', () => {
    expect(dayScale([], [], 400).height).toBe(0);
    expect(dayScale([60], [36], 400)).toMatchObject({ rows: [0], height: 0 });
    const same = dayScale([60, 60, 60], [36, 36, 36], 400);
    expect(same.rows).toEqual([0, 36, 72]);
    expect(same.at(60)).toBe(0);
  });
});

describe('hours', () => {
  it('is one block an hour, end to end, taller where rows were pushed apart', () => {
    const close = lay(day({ adhan: { ...day().adhan, dhuhr: hm(12, 10), asr: hm(12, 52) }, khutbah: hm(12, 31) }));
    const blocks = hourBlocks(close.times, close, 80, 70);
    expect(blocks.map((b) => b.hour)).toEqual([null, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19]);
    blocks.slice(1).forEach((b, i) => expect(b.top).toBeCloseTo(blocks[i]!.top + blocks[i]!.height, 6));
    expect(blocks[0]!.top).toBe(-80);
    expect(blocks.at(-1)!.top + blocks.at(-1)!.height).toBeCloseTo(close.height + 70, 6);
    const tall = (hour: number) => blocks.find((b) => b.hour === hour)!.height;
    expect(tall(9)).toBeCloseTo(60 * close.scale, 6);
    expect(tall(12)).toBeGreaterThan(tall(9));
  });
});
