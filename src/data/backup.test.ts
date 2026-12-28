/// <reference types="jest" />
import { checkBackup, exportBackup, MAX_BACKUP_SIZE, restoreBackup } from './backup';
import { createDriver } from './driver';
import type { TestStore } from './testing';
import { day, details, open } from './testSupport';

import app from '../../app.json';

const NOW = Date.UTC(2026, 11, 25, 12);
const stores: TestStore[] = [];
afterEach(async () => {
  for (const s of stores.splice(0)) await s.close();
});
async function fresh() {
  const s = await open();
  stores.push(s);
  return s;
}

async function filled() {
  const store = await fresh();
  const a = (await store.createMasjid(details({ nameAr: 'النور', city: 'Kochi', country: 'IN', notes: 'gate' }))).id;
  const b = (await store.createMasjid(details({ name: 'Bare', latitude: null, longitude: null, locationSource: null }))).id;
  const sound = await store.addSound({ title: 'Mine', fileName: 'mine.caf', durationMs: 900 });
  await store.saveDays(a, [
    day('2026-12-01', {
      iqama: { fajr: 320, isha: 1470 }, khutbah: 780, jumuahSalah: 795, estimatedAdhans: ['fajr'], acceptedWarnings: ['gap_over_90'], fromEstimate: ['ishaIqama', 'khutbah'],
      adhan: { fajr: 300, sunrise: 370, dhuhr: 750, asr: 960, maghrib: 1130, isha: 1460 }, photo: 'board.jpg',
    }),
    day('2026-12-02'),
  ]);
  await store.setCalcChoices(a, { method: 'karachi', fajrAngle: 18, isha: { mode: 'interval', minutes: 90 }, asr: 'hanafi', ramadanIsha: false });
  await store.setOverrides(a, '2026-12-02', { ishaIqama: 1450, taraweeh: 1300 });
  await store.setIqamaRule(a, 'fajr', { kind: 'gap', minutes: 20 });
  await store.setIqamaRule(a, 'khutbah', { kind: 'fixed', at: 780 });
  await store.follow(a, { method: 'karachi', asr: 'standard', minutes: { fajr: 1, sunrise: 0, dhuhr: 1, asr: 1, maghrib: 1, isha: 2 } }, { rules: {}, days: {} });
  await store.dismissIqamaSuggestion(a, 'asr');
  await store.setAlertPref(a, { alert: 'fajr.adhan', enabled: true, leadMin: 5, soundKey: `custom:${sound.id}`, vibrate: false });
  await store.setRamadanPrefs(a, { suhoorBeforeFajr: 10, taraweeh: { kind: 'fixed', minutes: 1250 }, rakats: 8, notes: 'upstairs' });
  await store.setHijri(a, { offset: 1, advanceAtMaghrib: false });
  await store.setHijri(b, { offset: -3, advanceAtMaghrib: true });
  await store.setFast('2027-02-08', true);
  await store.updateSettings({ theme: 'dark', language: 'ar', timeFormat: '24h', homeView: 'day_line', ramadanPreview: true });
  await store.setActive(b);
  return { store, a, b, sound };
}

/** Everything in the database, for "nothing changed". */
async function dump(store: TestStore) {
  const names = await store.driver.read((c) => c.all<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name"));
  const out: unknown[] = [];
  for (const { name } of names) out.push(name, await store.driver.read((c) => c.all(`SELECT * FROM ${name}`)));
  return out;
}

it('is readable, and leaves out photos, sounds, scheduled alerts and drafts', async () => {
  const { store, a } = await filled();
  await store.replaceScheduled([{ id: 'x', masjidId: a, fireAt: 1, hash: 'SECRETHASH', state: 'pending' }]);
  const id = await store.createImport(a, 'monthly', '2026-12', ['draft.jpg']);
  await store.saveDraft(id, { note: 'SECRETDRAFT' });
  const text = await exportBackup(store.driver, NOW);
  expect(text).not.toMatch(/SECRET|board\.jpg|draft\.jpg|mine\.caf/);
  expect(text).toContain('"isha": "00:20+1"');
  expect(JSON.parse(text)).toMatchObject({ format: 'saff-awwal-backup', version: 3, exportedAt: '2026-12-25T12:00:00.000Z', appVersion: app.expo.version });
  expect(checkBackup(text)).toEqual({
    problems: [], summary: { masjids: 2, days: 2, from: '2026-12-01', to: '2026-12-02', exportedAt: '2026-12-25T12:00:00.000Z' },
  });
});

it('restores to an identical export, erasing what was there, and notifies once', async () => {
  const { store } = await filled();
  const text = await exportBackup(store.driver, NOW);
  const listener = jest.fn();
  store.subscribe(listener);
  const extra = (await store.createMasjid(details({ name: 'Extra' }))).id;
  await store.saveDays(extra, [day('2026-12-09', { photo: 'extra.jpg' })]);
  await store.setFast('2027-02-09', true);
  listener.mockClear();

  expect(await store.restoreBackup(text)).toEqual({ ok: true, missingSounds: [] });
  expect(listener).toHaveBeenCalledTimes(1);
  expect(await exportBackup(store.driver, NOW)).toBe(text);
  expect(await store.photoFiles()).toEqual([]);
  expect(await store.getMasjid(extra)).toBeNull();
});

it('restores onto a new phone, where a missing custom sound becomes the beep and is reported', async () => {
  const { store, a } = await filled();
  const text = await exportBackup(store.driver, NOW);
  const other = await fresh();
  expect(await other.restoreBackup(text)).toEqual({ ok: true, missingSounds: [{ masjid: 'Masjid Noor', alert: 'fajr.adhan', title: 'Mine' }] });
  expect(await other.alertPrefs(a)).toContainEqual({ alert: 'fajr.adhan', enabled: true, leadMin: 5, soundKey: 'beep', vibrate: false });
  expect(await other.facts(a)).toEqual(await store.facts(a));
  expect(await other.settings()).toEqual(await store.settings());
});

it('restores an empty backup', async () => {
  const empty = await fresh();
  const text = await exportBackup(empty.driver, NOW);
  const { store } = await filled();
  expect(await store.restoreBackup(text)).toMatchObject({ ok: true });
  expect(await store.listMasjids()).toEqual([]);
});

type Edit = (b: any) => void;
const edit = (change: Edit) => (text: string) => {
  const b = JSON.parse(text);
  change(b);
  return JSON.stringify(b);
};
/** The masjid with everything in it: sorted by name it comes second. */
const full = (b: { masjids: { days: unknown[] }[] }) => b.masjids.findIndex((m) => m.days.length > 0);
const inFull = (change: Edit) => edit((b) => change(b.masjids[full(b)]));

it('restores a file of version 1, which knows no times confirmed from an estimate', async () => {
  const { store } = await filled();
  const old = edit((b) => {
    b.version = 1;
    for (const m of b.masjids) for (const d of m.days) delete d.fromEstimate;
  })(await store.exportBackup());
  expect((await store.restoreBackup(old)).ok).toBe(true);
});

it('restores a file of version 2, which knows no method that is followed', async () => {
  const { store } = await filled();
  const old = edit((b) => {
    b.version = 2;
    for (const m of b.masjids) delete m.follows;
  })(await store.exportBackup());
  expect((await store.restoreBackup(old)).ok).toBe(true);
  for (const { id } of await store.listMasjids()) expect((await store.facts(id)).follows).toBeNull();
});

it.each<[string, (text: string) => string, string]>([
  ['a method nobody knows', inFull((m) => (m.follows.method = 'mine')), 'bad_value'],
  ['minutes missing', inFull((m) => delete m.follows.minutes.isha), 'bad_value'],
  ['empty', () => '', 'not_json'],
  ['truncated', (t) => t.slice(0, t.length / 2), 'not_json'],
  ['not JSON', () => 'hello', 'not_json'],
  ['deeply nested', () => '['.repeat(200_000), 'not_json'],
  ['too large', () => ' '.repeat(MAX_BACKUP_SIZE + 1), 'too_large'],
  ['null', () => 'null', 'wrong_format'],
  ['an array', () => '[]', 'wrong_format'],
  ['another format', edit((b) => (b.format = 'x')), 'wrong_format'],
  ['newer version', edit((b) => { b.version = 4; b.masjids = 'whatever'; }), 'newer_version'],
  ['version as text', edit((b) => (b.version = '1')), 'bad_value'],
  ['missing section', edit((b) => delete b.fasts), 'missing'],
  ['masjids not a list', edit((b) => (b.masjids = {})), 'wrong_type'],
  ['unknown field', edit((b) => (b.extra = 1)), 'unknown_field'],
  ['prototype key', (t) => t.replace('"settings": {', '"settings": {"__proto__": {"a": 1},'), 'forbidden_key'],
  ['constructor key', inFull((m) => (m.calculation.constructor = {})), 'forbidden_key'],
  ['duplicate masjid', edit((b) => b.masjids.push(b.masjids[0])), 'duplicate'],
  ['duplicate date', inFull((m) => m.days.push(m.days[0])), 'duplicate'],
  ['duplicate override date', inFull((m) => m.overrides.push(m.overrides[0])), 'duplicate'],
  ['duplicate reminder', inFull((m) => m.reminders.push(m.reminders[0])), 'duplicate'],
  ['duplicate fast', edit((b) => b.fasts.push(b.fasts[0])), 'duplicate'],
  ['dangling active masjid', edit((b) => (b.activeMasjid = 'gone')), 'dangling_id'],
  ['no active masjid', edit((b) => (b.activeMasjid = null)), 'dangling_id'],
  ['odd id', inFull((m) => (m.id = 'a|b')), 'bad_value'],
  ['blank name', inFull((m) => (m.name = '  ')), 'bad_value'],
  ['name as number', inFull((m) => (m.name = 5)), 'wrong_type'],
  ['NUL in text', inFull((m) => (m.notes = 'a\u0000b')), 'wrong_type'],
  ['unknown zone', inFull((m) => (m.timezone = 'Mars/Olympus')), 'bad_zone'],
  ['huge latitude', inFull((m) => (m.latitude = 1e308)), 'out_of_range'],
  ['infinite longitude', (t) => t.replace('"longitude": 76.2', '"longitude": 1e999'), 'out_of_range'],
  ['NaN string', inFull((m) => (m.latitude = 'NaN')), 'wrong_type'],
  ['half a location', inFull((m) => (m.longitude = null)), 'bad_value'],
  ['Hijri offset', inFull((m) => (m.hijri.offset = 4)), 'out_of_range'],
  ['fractional Hijri offset', inFull((m) => (m.hijri.offset = 0.5)), 'out_of_range'],
  ['unknown method', inFull((m) => (m.calculation.method = 'mine')), 'bad_value'],
  ['Isha without a value', inFull((m) => (m.calculation.isha = { mode: 'angle' })), 'bad_value'],
  ['Ramadan Isha as text', inFull((m) => (m.calculation.ramadanIsha = 'no')), 'bad_value'],
  ['impossible date', inFull((m) => (m.days[0].date = '2026-02-30')), 'bad_date'],
  ['25 o\'clock', inFull((m) => (m.days[0].adhan.fajr = '25:00')), 'bad_time'],
  ['time as number', inFull((m) => (m.days[0].adhan.fajr = 300)), 'bad_time'],
  ['past noon next day', inFull((m) => (m.days[0].adhan.isha = '12:00+1')), 'bad_time'],
  ['missing adhan', inFull((m) => delete m.days[0].adhan.asr), 'missing'],
  ['prayers out of order', inFull((m) => (m.days[0].adhan.asr = '05:00')), 'order'],
  ['Iqama before Adhan', inFull((m) => (m.days[0].iqama.fajr = '04:00')), 'order'],
  ['Salah before Khutbah', inFull((m) => (m.days[0].jumuahSalah = '12:00')), 'order'],
  ['unknown source', inFull((m) => (m.days[0].source = 'guess')), 'bad_value'],
  ['unknown warning', inFull((m) => (m.days[0].acceptedWarnings = ['x'])), 'bad_value'],
  ['unknown override', inFull((m) => (m.overrides[0].times.noon = '12:00')), 'unknown_field'],
  ['unknown Iqama rule', inFull((m) => (m.iqamaRules.sunrise = { kind: 'gap', minutes: 1 })), 'unknown_field'],
  ['null Iqama rule', inFull((m) => (m.iqamaRules.fajr = null)), 'wrong_type'],
  ['fixed rule without time', inFull((m) => (m.iqamaRules.khutbah = { kind: 'fixed', minutes: 1 })), 'missing'],
  ['long lead', inFull((m) => (m.reminders[0].minutesBefore = 1e9)), 'out_of_range'],
  ['unknown sound', inFull((m) => (m.reminders[0].sound = 'gong')), 'bad_value'],
  ['enabled as text', inFull((m) => (m.reminders[0].enabled = 'yes')), 'wrong_type'],
  ['rakats', inFull((m) => (m.ramadan.rakats = 12)), 'bad_value'],
  ['Suhoor minutes', inFull((m) => (m.ramadan.suhoorMinutesBeforeFajr = 61)), 'out_of_range'],
  ['theme', edit((b) => (b.settings.theme = 'pink')), 'bad_value'],
])('refuses a file that is %s, and changes nothing', async (_name, spoil, code) => {
  const { store } = await filled();
  const bad = spoil(await exportBackup(store.driver, NOW));
  const before = await dump(store);
  const result = await store.restoreBackup(bad);
  expect(result).toMatchObject({ ok: false });
  if (!result.ok) {
    expect(result.problems.map((p) => p.code)).toContain(code);
    expect(result.problems[0]!.path).toMatch(/^\$/);
  }
  expect(checkBackup(bad).summary).toBeNull();
  expect(await dump(store)).toEqual(before);
});

it('keeps the old data when the swap fails part way', async () => {
  const { store } = await filled();
  const text = await exportBackup(store.driver, NOW);
  await store.setFast('2027-02-10', true);
  const before = await dump(store);
  let days = 0;
  const failing = createDriver({
    exec: (s) => store.driver.read((c) => c.exec(s)),
    all: <T>(s: string, p?: (string | number | null)[]) => store.driver.read((c) => c.all<T>(s, p)),
    run: async (s, p) => {
      if (s.includes('INSERT INTO timetable_day') && ++days === 2) throw new Error('disk full');
      await store.driver.read((c) => c.run(s, p));
    },
    close: async () => undefined,
  });
  await expect(restoreBackup(failing, text, NOW)).rejects.toThrow('disk full');
  expect(days).toBe(2);
  expect(await dump(store)).toEqual(before);
});
