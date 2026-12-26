import type { AdhanEvent, Prayer, Provenance, ResolvedDay, Timed, WallMinutes } from '../types';
import { zone } from '../zone';
import { findNext, hasTimes, isGuess, moments, timeOf, type DaysAround } from '.';

const hm = (h: number, m = 0) => h * 60 + m;
const LONDON = 'Europe/London';
type Clock = Record<AdhanEvent, WallMinutes | null>;
type IqamaAt = Partial<Record<Prayer, WallMinutes>>;
const ADHAN: Clock = { fajr: hm(6, 15), sunrise: hm(8, 5), dhuhr: hm(12, 5), asr: hm(13, 45), maghrib: hm(15, 56), isha: hm(17, 40) };
const IQAMA: IqamaAt = { fajr: hm(6, 45), dhuhr: hm(12, 45), asr: hm(14, 5), maghrib: hm(16, 1), isha: hm(19, 30) };
const CONFIRMED: Provenance = { kind: 'confirmed' };
const ESTIMATE: Provenance = { kind: 'estimate', from: ['2026-12-20'], confidence: 0.9, low: false };

interface Times { adhan?: Partial<Clock>; iqama?: IqamaAt; khutbah?: WallMinutes; jumuahSalah?: WallMinutes; estimated?: AdhanEvent[]; tz?: string }
const day = (date: string, { adhan, iqama = IQAMA, khutbah, jumuahSalah, estimated = [], tz = LONDON }: Times = {}): ResolvedDay => {
  const timed = (at: WallMinutes | null | undefined, from: Provenance = CONFIRMED): Timed | null =>
    at === null || at === undefined ? null : { at, instant: zone.toInstant(date, at, tz), from };
  const times = { ...ADHAN, ...adhan };
  const of = (e: AdhanEvent) => timed(times[e], estimated.includes(e) ? ESTIMATE : CONFIRMED);
  return {
    masjidId: 'm', date, timezone: tz, hijri: null, ramadan: null, issues: [],
    adhan: { fajr: of('fajr'), sunrise: of('sunrise'), dhuhr: of('dhuhr'), asr: of('asr'), maghrib: of('maghrib'), isha: of('isha') },
    iqama: { fajr: timed(iqama.fajr), dhuhr: timed(iqama.dhuhr), asr: timed(iqama.asr), maghrib: timed(iqama.maghrib), isha: timed(iqama.isha) },
    jumuah: khutbah === undefined && jumuahSalah === undefined ? null : { khutbah: timed(khutbah), salah: timed(jumuahSalah) },
  };
};
const none: Clock = { fajr: null, sunrise: null, dhuhr: null, asr: null, maghrib: null, isha: null };
const blank = (date: string) => day(date, { adhan: none, iqama: {} });
const thursday = '2026-12-24';
const friday = '2026-12-25';
const saturday = '2026-12-26';
const at = (date: string, h: number, m = 0, tz = LONDON) => zone.toInstant(date, hm(h, m), tz);
const next = (known: Partial<DaysAround>, now: number, tz = LONDON) => {
  const today = zone.today(tz, now);
  return findNext({ yesterday: blank(zone.addDays(today, -1)), today: blank(today), tomorrow: blank(zone.addDays(today, 1)), ...known }, now);
};

test('before Fajr, the Fajr Adhan is next and the row is not lit', () => {
  expect(next({ yesterday: day(thursday), today: day(friday) }, at(friday, 5))).toMatchObject({
    kind: 'next', when: 'today', minutes: 75, filling: null, moment: { field: 'fajr', at: hm(6, 15), date: friday, estimated: false },
  });
});

test('between an Adhan and its Iqama the row fills, and the Iqama is next', () => {
  expect(next({ today: day(thursday) }, at(thursday, 13, 53))).toMatchObject({
    moment: { field: 'asrIqama' }, minutes: 12, filling: { elapsed: 8, gap: 20 },
  });
});

test('at the minute of a time, that time has begun and the one after it is next', () => {
  expect(next({ today: day(thursday) }, at(thursday, 13, 45))).toMatchObject({ moment: { field: 'asrIqama' }, filling: { elapsed: 0, gap: 20 } });
  expect(next({ today: day(thursday) }, at(thursday, 14, 5))).toMatchObject({ moment: { field: 'maghrib' }, filling: null });
});

test('a started minute counts, so the countdown never reads 0', () => {
  const now = at(thursday, 13, 45);
  expect(next({ today: day(thursday) }, now - 1)).toMatchObject({ moment: { field: 'asr' }, minutes: 1 });
  expect(next({ today: day(thursday) }, now - 60_001)).toMatchObject({ minutes: 2 });
});

test('with no Iqama saved, the next Adhan follows and the row stays unlit', () => {
  const today = day(thursday, { iqama: {} });
  expect(next({ today }, at(thursday, 12, 30))).toMatchObject({ moment: { field: 'asr' }, filling: null });
});

test('Sunrise is never led with', () => {
  expect(next({ today: day(thursday, { iqama: {} }) }, at(thursday, 7))).toMatchObject({ moment: { field: 'dhuhr' } });
});

describe('Isha and its Iqama after midnight', () => {
  const late = (date: string) => day(date, {
    adhan: { fajr: hm(2, 30), sunrise: hm(3, 31), dhuhr: hm(12, 50), asr: hm(17, 25), maghrib: hm(22, 8), isha: hm(24, 20) },
    iqama: { isha: hm(24, 40) }, tz: 'Europe/Stockholm',
  });
  const STOCKHOLM = 'Europe/Stockholm';

  test('before midnight it is tonight’s', () => {
    expect(next({ today: late('2026-06-20') }, at('2026-06-20', 23, 50, STOCKHOLM), STOCKHOLM)).toMatchObject({
      when: 'today', minutes: 30, moment: { field: 'isha', at: hm(24, 20), date: '2026-06-20' },
    });
  });
  test('after midnight it still belongs to the evening before, even if the new day is not saved', () => {
    const saved = { yesterday: late('2026-06-20') };
    const now = at('2026-06-21', 0, 30, STOCKHOLM);
    expect(next(saved, now, STOCKHOLM)).toMatchObject({
      when: 'yesterday', day: { date: '2026-06-20' }, moment: { field: 'ishaIqama' }, minutes: 10, filling: { elapsed: 10, gap: 20 },
    });
    expect(next({ ...saved, today: late('2026-06-21') }, now, STOCKHOLM)).toMatchObject({ when: 'yesterday' });
  });
  test('once it has passed, the new day leads', () => {
    const now = at('2026-06-21', 0, 40, STOCKHOLM);
    expect(next({ yesterday: late('2026-06-20'), today: late('2026-06-21') }, now, STOCKHOLM)).toMatchObject({ when: 'today', moment: { field: 'fajr' } });
    expect(next({ yesterday: late('2026-06-20') }, now, STOCKHOLM)).toMatchObject({ kind: 'ask', for: 'today', date: '2026-06-21' });
  });
});

describe('Friday', () => {
  const jumuah = { khutbah: hm(13), jumuahSalah: hm(13, 30) };
  test('the Khutbah and the Salah take their places in the order of the day', () => {
    const today = day(friday, jumuah);
    expect(moments(today).map((m) => m.field)).toEqual([
      'fajr', 'fajrIqama', 'dhuhr', 'dhuhrIqama', 'khutbah', 'jumuahSalah', 'asr', 'asrIqama', 'maghrib', 'maghribIqama', 'isha', 'ishaIqama',
    ]);
    expect(next({ today }, at(friday, 12, 50))).toMatchObject({ moment: { field: 'khutbah' }, minutes: 10, filling: null });
    expect(next({ today }, at(friday, 13, 10))).toMatchObject({ moment: { field: 'jumuahSalah' }, filling: null });
  });
  test('a Khutbah at the minute of the Dhuhr Adhan comes after it and loses nothing', () => {
    const fields = moments(day(friday, { khutbah: hm(12, 5) })).map((m) => m.field);
    expect(fields.slice(2, 5)).toEqual(['dhuhr', 'khutbah', 'dhuhrIqama']);
  });
});

describe('after the last time of the day', () => {
  const now = at(friday, 20);
  test('tomorrow’s saved Fajr is next', () => {
    expect(next({ today: day(friday), tomorrow: day(saturday) }, now)).toMatchObject({
      when: 'tomorrow', day: { date: saturday }, moment: { field: 'fajr', date: saturday }, minutes: 10 * 60 + 15,
    });
  });
  test('without it, tomorrow’s times are asked for and today’s stay in view', () => {
    const today = day(friday);
    expect(next({ today }, now)).toEqual({ kind: 'ask', for: 'tomorrow', date: saturday, day: today });
  });
});

test('nothing saved for today asks for today, and never leads with tomorrow', () => {
  const ask = { kind: 'ask', for: 'today', date: friday };
  expect(next({}, at(friday, 9))).toMatchObject(ask);
  expect(next({ yesterday: day(thursday), tomorrow: day(saturday) }, at(friday, 9))).toMatchObject(ask);
});

test('an estimate is marked, and the masjid’s own Iqama beside it is not', () => {
  const today = day(thursday, { estimated: ['asr'] });
  expect(next({ today }, at(thursday, 13))).toMatchObject({ moment: { field: 'asr', estimated: true } });
  expect(next({ today }, at(thursday, 13, 50))).toMatchObject({ moment: { field: 'asrIqama', estimated: false } });
});

describe('nights the clocks change', () => {
  test('spring: an hour less until Fajr', () => {
    // London, 29 March 2026: 01:00 becomes 02:00.
    const saved = { today: day('2026-03-28'), tomorrow: day('2026-03-29') };
    expect(next(saved, at('2026-03-28', 23))).toMatchObject({ when: 'tomorrow', minutes: 6 * 60 + 15 });
  });
  test('autumn: an hour more', () => {
    // London, 25 October 2026: 02:00 becomes 01:00.
    const saved = { today: day('2026-10-24'), tomorrow: day('2026-10-25') };
    expect(next(saved, at('2026-10-24', 23))).toMatchObject({ when: 'tomorrow', minutes: 8 * 60 + 15 });
  });
  test('an Iqama across the change fills by real minutes, not by the clock', () => {
    // 12:30 AM to 2:10 AM on the spring night is 40 minutes.
    const yesterday = day('2026-03-28', { adhan: { isha: hm(24, 30) }, iqama: { isha: hm(26, 10) } });
    const now = zone.toInstant('2026-03-28', hm(24, 40), LONDON);
    expect(next({ yesterday }, now)).toMatchObject({ minutes: 30, filling: { elapsed: 10, gap: 40 } });
  });
});

test('a masjid in another timezone goes by its own date and clock', () => {
  const AUCKLAND = 'Pacific/Auckland';
  // Friday noon in London is 1 AM on Saturday in Auckland.
  const now = Date.UTC(2026, 11, 25, 12);
  expect(next({}, now, AUCKLAND)).toMatchObject({ kind: 'ask', date: saturday });
  expect(next({ today: day(saturday, { tz: AUCKLAND }) }, now, AUCKLAND)).toMatchObject({ moment: { field: 'fajr', date: saturday }, minutes: 5 * 60 + 15 });
});

describe('times that are missing', () => {
  const light = { adhan: { fajr: null, isha: null }, iqama: {} };
  test('a prayer with no time is passed over, and said to be', () => {
    expect(next({ today: day(friday, light) }, at(friday, 5))).toMatchObject({ moment: { field: 'dhuhr' }, skips: ['fajr'] });
  });
  test('after Maghrib, Isha and Fajr are both named before tomorrow’s Dhuhr', () => {
    expect(next({ today: day(friday, light), tomorrow: day(saturday, light) }, at(friday, 20))).toMatchObject({
      when: 'tomorrow', moment: { field: 'dhuhr' }, skips: ['isha', 'fajr'],
    });
  });
  test('nothing is said once a later time has begun, or when nothing is missing', () => {
    expect(next({ today: day(friday, light) }, at(friday, 12, 30))).toMatchObject({ moment: { field: 'asr' }, skips: [] });
    expect(next({ today: day(friday) }, at(friday, 5))).toMatchObject({ skips: [] });
  });
  test('a one-day Iqama alone does not make a day', () => {
    const only = day(friday, { adhan: none, iqama: { asr: hm(14, 5) } });
    expect(hasTimes(only)).toBe(false);
    expect(next({ today: only }, at(friday, 9))).toMatchObject({ kind: 'ask', for: 'today' });
  });
});

test('an estimated Fajr before midnight belongs to the date it is for, and leads the evening before', () => {
  const tomorrow = day(saturday, { adhan: { fajr: -10 }, estimated: ['fajr'] });
  expect(next({ today: day(friday), tomorrow }, at(friday, 23, 40))).toMatchObject({
    when: 'tomorrow', minutes: 10, moment: { field: 'fajr', date: saturday, at: -10, estimated: true },
  });
});

test('only the app’s own times are guesses; a one-day change is the user’s', () => {
  const [time] = [timeOf(day(friday), 'asr')!];
  expect(isGuess(null)).toBe(false);
  expect(isGuess(time)).toBe(false);
  expect(isGuess({ ...time, from: { kind: 'override' } })).toBe(false);
  expect(isGuess({ ...time, from: ESTIMATE })).toBe(true);
  expect(isGuess({ ...time, from: { kind: 'calculated' } })).toBe(true);
});
