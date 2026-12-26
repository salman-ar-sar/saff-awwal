import type { ResolvedDay, WidgetEntry, WidgetSnapshot } from '@/core/types';
import { buildWidget } from '@/core/widget';
import { zone } from '@/core/zone';
import { day, details } from '@/data/testSupport';
import { createTestStore, type TestStore } from '@/data/testing';
import type { Language } from '@/i18n/types';

import { createReminders } from './reminders';
import { resolveDays } from './resolved-days';
import { createWidgetPublisher, widgetPort, widgetWords } from './widget';

const KOLKATA = 'Asia/Kolkata';
const hm = (h: number, m = 0) => h * 60 + m;
const IQAMA = { fajr: hm(5, 30), dhuhr: hm(12, 45), asr: hm(16, 15), maghrib: hm(18, 55), isha: hm(20, 30) };
const unplaced = { latitude: null, longitude: null, locationSource: null } as const;

let store: TestStore;
let clock: number;
let published: (WidgetSnapshot | null)[];
const publish = (over = {}) => createWidgetPublisher({
  now: () => clock, language: (s): Language => (s === 'ar' ? 'ar' : 'en'), uses24h: () => false,
  port: { publish: async (s) => void published.push(s) }, ...over,
})(store);
const last = async () => {
  await publish();
  return published[published.length - 1]!;
};
/** What a widget would show, chosen the way both of them do. */
const shown = (s: WidgetSnapshot, at: number): WidgetEntry | undefined => (at >= s.staleAfter ? undefined : s.entries.findLast((e) => e.from <= at));
const at = (date: string, minutes: number, tz = KOLKATA) => zone.toInstant(date, minutes, tz);

beforeEach(async () => {
  published = [];
  clock = at('2026-12-24', hm(16, 5)); // a Thursday, between the Asr Adhan and Iqama
  store = await createTestStore({ now: () => clock });
});
afterEach(() => store.close());

const placed = async (over = {}) => {
  const { id } = await store.createMasjid(details({ nameAr: 'مسجد النور', ...over }));
  await store.saveDays(id, [day('2026-12-24', { iqama: IQAMA })]);
  return id;
};

test('no masjid, nothing to show', async () => {
  await publish();
  expect(published).toEqual([null]);
});

test('starts with what is next now, and moves on at each time', async () => {
  await placed();
  const s = await last();
  expect(s).toMatchObject({ v: 1, masjid: 'Masjid Noor', rtl: false });
  expect(s.entries[0]).toMatchObject({
    from: at('2026-12-24', hm(16)), gregorian: 'Thursday 24 December', nextLabel: 'Asr Iqama', nextAt: at('2026-12-24', hm(16, 15)),
    nextTimeText: '4:15', nextNote: null, nextEstimated: false, iqamaText: null, dayLabel: null, spoken: 'Asr Iqama, 4:15 PM',
  });
  expect(s.entries[1]).toMatchObject({ from: at('2026-12-24', hm(16, 15)), nextLabel: 'Maghrib Adhan', nextTimeText: '6:50', iqamaText: 'Iqama 6:55' });
  const rows = s.days[s.entries[0]!.day]!;
  expect(rows.map((r) => r.name)).toEqual(['Fajr', 'Sunrise', 'Dhuhr', 'Asr', 'Maghrib', 'Isha']);
  expect(rows[s.entries[0]!.row]).toMatchObject({ name: 'Asr', adhan: { text: '4:00' }, iqama: { text: '4:15' }, spoken: 'Asr Adhan, 4:00 PM, Asr Iqama, 4:15 PM' });
  for (const e of s.entries) expect(e.nextAt).toBeGreaterThan(e.from);
  expect(s.entries.map((e) => e.from)).toEqual([...new Set(s.entries.map((e) => e.from))].sort((a, b) => a - b));
});

test('every entry says what Home would say, and a week is covered', async () => {
  const id = await placed();
  const s = await last();
  const days = await resolveDays(store, id, '2026-12-23', 9);
  const times = days.flatMap((d) => [d.adhan.fajr, d.adhan.dhuhr, d.adhan.asr, d.adhan.maghrib, d.adhan.isha, ...Object.values(d.iqama), d.jumuah?.khutbah, d.jumuah?.salah])
    .flatMap((x) => (x ? [x.instant] : [])).sort((a, b) => a - b);
  expect(s.staleAfter).toBe(at('2026-12-31', 0));
  for (let t = clock; t < s.staleAfter; t += 7 * 60_000) expect(shown(s, t)?.nextAt).toBe(times.find((x) => x > t));
  expect(shown(s, s.staleAfter)).toBeUndefined();
});

test('estimated times are marked, saved ones are not', async () => {
  await placed();
  const s = await last();
  const tomorrow = shown(s, at('2026-12-24', hm(23)))!;
  expect(tomorrow).toMatchObject({ nextLabel: 'Fajr Adhan', nextEstimated: true, dayLabel: 'Tomorrow', iqamaEstimated: true });
  expect(tomorrow.spoken).toMatch(/^Fajr Adhan, Tomorrow, .+ AM, Estimate, Fajr Iqama, .+ AM, Estimate$/);
  expect(s.days[tomorrow.day]![tomorrow.row]!.adhan!.estimated).toBe(true);
  expect(s.days[s.entries[0]!.day]!.some((r) => r.adhan?.estimated || r.iqama?.estimated)).toBe(false);
});

test('the Friday times have rows of their own, in the last column', async () => {
  const id = await placed();
  await store.saveDays(id, [day('2026-12-25', { khutbah: hm(12, 55), jumuahSalah: hm(13, 15) })]);
  const s = await last();
  const e = shown(s, at('2026-12-25', hm(13)))!;
  expect(e).toMatchObject({ nextLabel: 'Jumu’ah Salah', nextTimeText: '1:15' });
  const rows = s.days[e.day]!;
  expect(rows.map((r) => r.name)).toEqual(['Fajr', 'Sunrise', 'Dhuhr', 'Khutbah', 'Salah', 'Asr', 'Maghrib', 'Isha']);
  expect(rows[e.row]).toMatchObject({ name: 'Salah', adhan: null, iqama: { text: '1:15' } });
  expect(shown(s, at('2026-12-25', hm(16, 20)))).toMatchObject({ nextLabel: 'Maghrib Adhan', row: 6 });
});

test('an Isha after midnight stays next past midnight, with its own day and AM', async () => {
  const { id } = await store.createMasjid(details(unplaced));
  const late = { adhan: { ...day('2026-12-24').adhan, isha: hm(24, 20) }, iqama: { isha: hm(24, 40) } };
  await store.saveDays(id, [day('2026-12-24', late), day('2026-12-25', late)]);
  const s = await last();
  expect(shown(s, at('2026-12-25', hm(0, 5)))).toMatchObject({
    gregorian: 'Friday 25 December', nextLabel: 'Isha Adhan', nextTimeText: '12:20', nextNote: 'AM', iqamaText: 'Iqama 12:40 AM', dayLabel: 'Thursday',
    from: at('2026-12-25', 0),
  });
  clock = at('2026-12-25', hm(0, 30));
  expect((await last()).entries[0]).toMatchObject({ nextLabel: 'Isha Iqama', from: at('2026-12-25', hm(0, 20)) });
});

test('the night the clocks change, countdowns are in real time', async () => {
  const tz = 'Europe/London';
  const { id } = await store.createMasjid(details({ timezone: tz, ...unplaced }));
  await store.saveDays(id, [day('2027-03-27'), day('2027-03-28')]);
  clock = at('2027-03-27', hm(23), tz);
  const s = await last();
  // Fajr is at 5:00 on both dates, but only 5 hours after 23:00 and not 6.
  expect(s.entries[0]).toMatchObject({ nextLabel: 'Fajr Adhan', nextTimeText: '5:00', nextAt: clock + 5 * 3_600_000 });
  expect(s.entries[1]).toMatchObject({ from: at('2027-03-28', 0, tz), dayLabel: null, gregorian: 'Sunday 28 March' });
});

test('the Hijri date changes at Maghrib or at midnight, as the masjid does', async () => {
  const id = await placed();
  const evening = async (advanceAtMaghrib: boolean) => {
    await store.setHijri(id, { offset: 0, advanceAtMaghrib });
    const s = await last();
    return [hm(18, 49), hm(18, 50), hm(24)].map((m) => shown(s, at('2026-12-24', m))!.hijri);
  };
  expect(await evening(true)).toEqual(['15 Rajab 1448 AH', '16 Rajab 1448 AH', '16 Rajab 1448 AH']);
  expect(await evening(false)).toEqual(['15 Rajab 1448 AH', '15 Rajab 1448 AH', '16 Rajab 1448 AH']);
});

test('without tomorrow’s times it ends after the last time of today, even with later dates saved', async () => {
  const { id } = await store.createMasjid(details(unplaced));
  await store.saveDays(id, [day('2026-12-24', { iqama: IQAMA }), day('2026-12-26')]);
  const s = await last();
  expect(s.staleAfter).toBe(at('2026-12-24', IQAMA.isha));
  expect(s.text.stale).toBe('Open Saff Awwal to see the next times');
  expect(shown(s, at('2026-12-26', hm(6)))).toBeUndefined();
  clock = at('2026-12-25', hm(9));
  expect(await last()).toMatchObject({ entries: [], days: [], staleAfter: at('2026-12-25', 0) });
});

test('a prayer the sun gives no time for is named, not passed over', () => {
  const none = (date: string): ResolvedDay => {
    const timed = (m: number) => ({ at: m, instant: at(date, m), from: { kind: 'calculated' as const } });
    return {
      masjidId: 'm', date, timezone: KOLKATA, hijri: null, ramadan: null, issues: [], jumuah: null,
      adhan: { fajr: timed(200), sunrise: timed(240), dhuhr: timed(750), asr: timed(1000), maghrib: timed(1330), isha: null },
      iqama: { fajr: null, dhuhr: null, asr: null, maghrib: null, isha: null },
    };
  };
  const s = buildWidget({
    masjid: 'North', days: ['2026-06-20', '2026-06-21', '2026-06-22', '2026-06-23'].map(none), hijri: { offset: 0, advanceAtMaghrib: true },
    now: at('2026-06-21', hm(23)), lang: 'en', clock: '24h', words: widgetWords('en'),
  });
  expect(s.entries[0]).toMatchObject({ nextLabel: 'Fajr Adhan', nextTimeText: '03:20', skips: 'Before that, no time for Isha' });
  expect(s.days[0]!.find((r) => r.name === 'Isha')).toMatchObject({ adhan: { text: '–' }, iqama: { text: '–' }, spoken: 'Isha' });
});

test('Arabic and the 24-hour clock', async () => {
  await placed();
  await store.updateSettings({ language: 'ar', timeFormat: '24h' });
  const s = await last();
  expect(s).toMatchObject({ rtl: true, masjid: 'مسجد النور', text: { in: 'بعد %s', inAbout: 'بعد نحو %s' } });
  expect(s.entries[0]).toMatchObject({ gregorian: 'الخميس 24 ديسمبر', nextLabel: 'إقامة العصر', nextTimeText: '16:15', nextNote: null, hijri: '15 رجب 1448 هـ' });
});

test('switching the masjid replaces everything', async () => {
  const first = await placed();
  const { id } = await store.createMasjid(details({ name: 'Al-Huda', ...unplaced }));
  await store.saveDays(id, [day('2026-12-24', { iqama: { ...IQAMA, asr: hm(16, 30) } })]);
  expect((await last()).masjid).toBe('Masjid Noor');
  await store.setActive(id);
  const s = await last();
  expect(s).toMatchObject({ masjid: 'Al-Huda', entries: [{ nextTimeText: '4:30' }, {}, {}, {}, {}] });
  await store.deleteMasjid(id, first);
  expect((await last()).masjid).toBe('Masjid Noor');
});

test('stays small at its fullest, in either language', async () => {
  const id = await placed({ name: 'م'.repeat(300), nameAr: null });
  await store.saveDays(id, [day('2026-12-25', { iqama: IQAMA, khutbah: hm(12, 55), jumuahSalah: hm(13, 15) })]);
  for (const language of ['en', 'ar'] as const) {
    await store.updateSettings({ language });
    clock = at('2026-12-25', 0);
    const s = await last();
    expect([...s.masjid]).toHaveLength(80);
    expect(s.entries.length).toBeGreaterThan(60);
    expect(Buffer.byteLength(JSON.stringify(s))).toBeLessThan(64_000);
  }
});

test('a failure is kept from the app, and only the snapshot leaves', async () => {
  await placed();
  await expect(publish({ port: { publish: () => Promise.reject(new Error('disk full')) } })).resolves.toBeUndefined();
  await expect(widgetPort.publish(null)).resolves.toBeUndefined();
  await expect(widgetPort.canPin()).resolves.toBe(false);
  const json = JSON.stringify(await last());
  for (const secret of ['latitude', '10.5', '76.2', KOLKATA]) expect(json).not.toContain(secret);
  jest.spyOn(store, 'settings').mockRejectedValue(new Error('locked'));
  await expect(publish()).resolves.toBeUndefined();
});

test('the coordinator updates the widget after its own work, at the start, on a change and from the background', async () => {
  await placed();
  const order: string[] = [];
  const reminders = createReminders({
    now: () => clock, cap: 64, checkSounds: async (s) => s, rearm: async () => void order.push('reminders'), askPermission: async () => false,
    createPort: () => { throw new Error('no port'); },
    language: () => 'en', uses24h: () => false, consent: { given: () => false, give: () => undefined }, saved: { read: () => null, write: () => undefined },
    widget: async (from) => void order.push(from === store ? 'widget' : 'other'),
  });
  await expect(reminders.topUp(async () => store)).rejects.toThrow('no port');
  expect(order).toEqual(['reminders', 'widget']);
  const stop = reminders.start(store);
  await reminders.now();
  expect(order.slice(2)).toEqual(expect.arrayContaining(['widget']));
  stop();
});
