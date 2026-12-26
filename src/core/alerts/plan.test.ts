import { engine } from '../engine';
import { factsOf } from '../engine/testing';
import { hijriMonth } from '../hijri';
import { zone } from '../zone';
import { ALERT_KINDS, parseAlertId, planner } from '.';
import { day, hm, prefs, week, type DayOver } from './testing';

const thursday = '2026-12-24';
const friday = '2026-12-25';
const at = (date: string, h: number, m = 0, tz = 'Europe/London') => zone.toInstant(date, hm(h, m), tz);
const plan = (days: ReturnType<typeof week>, p = prefs(), now = at(days[0]!.date, 0), limit = 200) => planner.plan('m1', days, p, now, limit);
const one = (kind: string, date: string, over: DayOver = {}, leadMin = 10, now = at(date, 0, 0, over.tz)) =>
  plan([day(date, over)], prefs({ leadMin }, [kind]), now).alerts.filter((a) => a.kind !== 'openApp');

test('an Adhan sounds at its time, an Iqama its lead before', () => {
  expect(one('dhuhr.adhan', thursday)).toEqual([{
    id: `m1|${thursday}|dhuhr.adhan`, kind: 'dhuhr.adhan', date: thursday, fireAt: at(thursday, 12, 29), leadMin: 0, soundKey: 'beep', vibrate: true,
    event: { field: 'dhuhr', at: hm(12, 29), instant: at(thursday, 12, 29), estimated: false },
  }]);
  expect(one('dhuhr.iqama', thursday)).toMatchObject([{ fireAt: at(thursday, 12, 35), leadMin: 10, event: { field: 'dhuhrIqama', at: hm(12, 45) } }]);
});

test('a lead of 0 sounds at the Iqama', () => {
  expect(one('asr.iqama', thursday, {}, 0)).toMatchObject([{ fireAt: at(thursday, 15, 50), leadMin: 0 }]);
});

test('a lead longer than the gap starts at the Adhan and says the real minutes', () => {
  expect(one('maghrib.iqama', thursday, {}, 30)).toMatchObject([{ fireAt: at(thursday, 18), leadMin: 15 }]);
});

test('an Adhan wrongly after its Iqama never pushes the alert past the Iqama', () => {
  expect(one('asr.iqama', thursday, { adhan: { asr: hm(16) } })).toMatchObject([{ fireAt: at(thursday, 15, 40), leadMin: 10 }]);
});

test('without an Adhan the whole lead is kept', () => {
  expect(one('asr.iqama', thursday, { adhan: { asr: null } }, 30)).toMatchObject([{ fireAt: at(thursday, 15, 20), leadMin: 30 }]);
});

test('a lead that has begun, or begins now, is skipped rather than sent late', () => {
  expect(one('dhuhr.iqama', thursday, {}, 10, at(thursday, 12, 35))).toEqual([]);
  expect(one('dhuhr.iqama', thursday, {}, 10, at(thursday, 12, 34))).toHaveLength(1);
});

test('on Friday the Dhuhr Iqama alert is for the Khutbah, or stays if there is none', () => {
  expect(one('dhuhr.iqama', friday)).toMatchObject([{ id: `m1|${friday}|dhuhr.iqama`, fireAt: at(friday, 12, 50), event: { field: 'khutbah', at: hm(13) } }]);
  expect(one('dhuhr.iqama', friday, { khutbah: null })).toMatchObject([{ event: { field: 'dhuhrIqama' } }]);
  expect(one('dhuhr.iqama', friday, { khutbah: null, iqama: { dhuhr: null } })).toEqual([]);
  expect(one('dhuhr.iqama', friday, { khutbah: hm(12, 15) })).toMatchObject([{ fireAt: at(friday, 12, 5) }]); // before Dhuhr
});

test('Ramadan alerts exist only in Ramadan', () => {
  const kinds = ['suhoor', 'iftar', 'taraweeh'];
  expect(plan([day(thursday)], prefs({}, kinds)).alerts).toEqual([]);
  expect(plan([day(thursday, { ramadan: true })], prefs({}, kinds)).alerts).toMatchObject([
    { kind: 'suhoor', fireAt: at(thursday, 4, 50) }, { kind: 'iftar', fireAt: at(thursday, 18), leadMin: 0 }, { kind: 'openApp' }, { kind: 'taraweeh', fireAt: at(thursday, 20, 50) },
  ].sort((a, b) => (a.kind === 'openApp' ? 1 : 0) - (b.kind === 'openApp' ? 1 : 0)));
});

test('Taraweeh is planned for the first night of Ramadan and not on the eve of Eid', () => {
  const m = factsOf({
    timezone: 'Europe/London', lat: 51.5, lon: -0.12,
    ramadan: { suhoorBeforeFajr: 0, taraweeh: { kind: 'after_isha', minutes: 15 }, preview: false },
  });
  const fit = engine.fit(m);
  const month = hijriMonth(1448, 9)!;
  const dates = (from: string) => {
    const days = [0, 1, 2].map((i) => engine.resolve(m, fit, zone.addDays(from, i)));
    return planner.plan('m', days, prefs({}, ['taraweeh']), at(from, 0), 200).alerts.filter((a) => a.kind === 'taraweeh').map((a) => a.date);
  };
  const eve = zone.addDays(month[0]!, -1);
  expect(dates(eve)).toEqual([eve, month[0], month[1]]);
  const last = month[month.length - 1]!;
  expect(dates(zone.addDays(last, -1))).toEqual([zone.addDays(last, -1)]);
});

test('estimates are marked, and days without times are skipped', () => {
  expect(one('asr.adhan', thursday, { estimated: true })).toMatchObject([{ event: { estimated: true } }]);
  const empty = { fajr: null, dhuhr: null, asr: null, maghrib: null, isha: null };
  expect(plan([day(thursday, { adhan: empty, iqama: empty })])).toEqual({ alerts: [], coverageEnds: null, dropped: 0 });
});

test('after midnight, last night’s Isha still counts and keeps its own date', () => {
  const late = { adhan: { isha: hm(24, 20) }, iqama: { isha: hm(24, 40) } };
  const { alerts } = plan([day(thursday, late), day(friday, late)], prefs({}, ['isha.adhan', 'isha.iqama']), at(friday, 0, 10));
  expect(alerts.slice(0, 2)).toMatchObject([
    { id: `m1|${thursday}|isha.adhan`, fireAt: at(friday, 0, 20) }, { id: `m1|${thursday}|isha.iqama`, fireAt: at(friday, 0, 30) },
  ]);
});

test.each([
  ['spring forward', '2026-03-29', hm(0, 50), hm(2, 10)], // 01:00 becomes 02:00: 20 real minutes between them
  ['fall back', '2026-10-25', hm(0, 50), hm(2, 0)], // 01:00 to 02:00 happens twice: 130 real minutes
])('on a clock-change night (%s) the lead is real minutes', (_, date, adhan, iqama) => {
  const [alert] = one('fajr.iqama', date, { adhan: { fajr: adhan }, iqama: { fajr: iqama } });
  expect(alert!.event!.instant - alert!.fireAt).toBe(10 * 60_000);
  expect(alert!.fireAt).toBeGreaterThanOrEqual(zone.toInstant(date, adhan, 'Europe/London'));
});

test('a lead across the skipped hour is cut by real minutes, not by the clock', () => {
  const [alert] = one('fajr.iqama', '2026-03-29', { adhan: { fajr: hm(0, 50) }, iqama: { fajr: hm(2, 10) } }, 30);
  expect(alert!.leadMin).toBe(20);
});

test('everything on, in Ramadan: 63 alerts and one to open the app, just before cover ends', () => {
  const { alerts, coverageEnds, dropped } = plan(week(thursday, 9, { ramadan: true }), prefs(), undefined, 64);
  expect(alerts).toHaveLength(64);
  expect(dropped).toBe(13 * 7 - 63);
  const last = alerts.at(-2)!;
  expect(coverageEnds).toBe(last.fireAt);
  expect(alerts.at(-1)).toMatchObject({ id: 'm1|openApp', kind: 'openApp', event: null, fireAt: last.fireAt - 60_000 });
  expect(new Set(alerts.map((a) => a.id)).size).toBe(64);
});

test('the nearest win: every alert before cover ends is there', () => {
  const days = week(thursday);
  const all = plan(days);
  const some = plan(days, prefs(), undefined, 20);
  expect(all.dropped).toBe(0);
  expect(some.dropped).toBe(all.alerts.length - 1 - 19);
  const before = (alerts: typeof all.alerts) => alerts.filter((a) => a.kind !== 'openApp' && a.fireAt < some.coverageEnds!).map((a) => a.id);
  expect(before(some.alerts)).toEqual(before(all.alerts));
});

test('plans seven dates from the first with something to come', () => {
  const { alerts } = plan(week(thursday, 12), prefs({}, ['asr.adhan']), at(thursday, 16));
  expect(alerts.filter((a) => a.kind === 'asr.adhan').map((a) => a.date)).toEqual(week(friday, 7).map((d) => d.date));
});

test.each([[0, []], [-3, []], [1, ['fajr.adhan']], [2, ['fajr.adhan', 'openApp']]])('with %i slots', (limit, kinds) => {
  const result = plan([day(thursday)], prefs(), undefined, limit);
  expect(result.alerts.map((a) => a.kind)).toEqual(kinds);
  expect(result.dropped).toBe(10 - kinds.filter((k) => k !== 'openApp').length);
});

test('days of another masjid are ignored', () => {
  expect(plan([day(thursday, { id: 'm2' })]).alerts).toEqual([]);
});

test('ids are read back, and strangers are not', () => {
  for (const { id, kind } of plan([day(thursday, { ramadan: true })]).alerts) expect(parseAlertId(id)).toMatchObject({ masjidId: 'm1', kind });
  for (const id of ['', 'saffTest', 'm1|x|fajr.adhan', `m1|${thursday}|lunch`, `m1|${thursday}|suhoor|x`]) expect(parseAlertId(id)).toBeNull();
  expect(ALERT_KINDS).toHaveLength(13);
});
