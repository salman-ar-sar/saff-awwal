/// <reference types="jest" />
import { ConstraintError } from './errors';
import type { TestStore } from './testing';
import { day, details, open } from './testSupport';

let store: TestStore;
let m: string;
beforeEach(async () => {
  store = await open();
  m = (await store.createMasjid(details())).id;
});
afterEach(() => store.close());

const run = (statement: string) => store.driver.transaction((c) => c.run(statement));

it.each([
  ['blank name', { name: '   ' }],
  ['null name', { name: null as never }],
  ['latitude', { latitude: 90.1 }],
  ['longitude', { longitude: -180.1 }],
  ['latitude NaN', { latitude: NaN }],
  ['location source', { locationSource: 'guess' as never }],
  ['missing timezone', { timezone: null as never }],
])('masjid: %s, on create and update', async (_name, bad) => {
  await expect(store.createMasjid(details(bad))).rejects.toThrow(ConstraintError);
  await expect(store.updateMasjid(m, bad)).rejects.toThrow(ConstraintError);
  expect(await store.listMasjids()).toHaveLength(1);
  expect(await store.getMasjid(m)).toMatchObject(details());
});

it.each([['theme'], ['timeFormat'], ['language'], ['homeView']])('app_state: %s', async (key) => {
  await expect(store.updateSettings({ [key]: 'x' })).rejects.toThrow(ConstraintError);
  expect(await store.settings()).toMatchObject({ theme: 'system', timeFormat: 'system', language: 'system', homeView: 'front_row' });
});

const adhan = day('2026-11-01').adhan;
it.each([
  ['date shape', { date: '1 Nov' }],
  ['source', { source: 'guess' as never }],
  ['unknown import', { importId: 'nope' }],
  ['missing adhan', { adhan: { ...adhan, asr: undefined as never } }],
  ['negative Fajr', { adhan: { ...adhan, fajr: -1 } }],
  ['sunrise order', { adhan: { ...adhan, sunrise: 300 } }],
  ['dhuhr order', { adhan: { ...adhan, dhuhr: 370 } }],
  ['asr order', { adhan: { ...adhan, asr: 750 } }],
  ['maghrib order', { adhan: { ...adhan, maghrib: 960 } }],
  ['isha order', { adhan: { ...adhan, isha: 1130 } }],
  ['isha limit', { adhan: { ...adhan, isha: 2160 } }],
  ['fajr iqama', { iqama: { fajr: 299 } }],
  ['dhuhr iqama', { iqama: { dhuhr: 749 } }],
  ['asr iqama', { iqama: { asr: 959 } }],
  ['maghrib iqama', { iqama: { maghrib: 1129 } }],
  ['isha iqama', { iqama: { isha: 1209 } }],
  ['salah before khutbah', { khutbah: 800, jumuahSalah: 799 }],
])('timetable_day: %s rolls back the whole save', async (_name, bad) => {
  const listener = jest.fn();
  store.subscribe(listener);
  await expect(store.saveDays(m, [day('2026-11-02'), day('2026-11-01', bad)])).rejects.toThrow(ConstraintError);
  expect(await store.history(m)).toEqual([]);
  expect(listener).not.toHaveBeenCalled();
});

it('timetable_day: a failed replace keeps the old row', async () => {
  await store.saveDays(m, [day('2026-11-01')]);
  const before = await store.getDay(m, '2026-11-01');
  await expect(store.saveDays(m, [day('2026-11-01', { ifExists: 'replace', iqama: { fajr: 1 } })])).rejects.toThrow(ConstraintError);
  expect(await store.getDay(m, '2026-11-01')).toEqual(before);
});

// Tables and columns the MasjidStore has no writer for yet: checked through its driver.
const stamp = 'created_at, updated_at';
const override = (id: string, field: string, value: number) =>
  `INSERT INTO day_override (id, masjid_id, service_date, field, value_min, ${stamp}) VALUES ('${id}', '$M', '2026-11-01', '${field}', ${value}, 1, 1)`;
const rule = (id: string, prayer: string, kind: string, value: string) =>
  `INSERT INTO iqama_rule (id, masjid_id, prayer, kind, value_min, ${stamp}) VALUES ('${id}', '$M', '${prayer}', '${kind}', ${value}, 1, 1)`;
const profile = (columns: string, values: string) => `INSERT INTO calc_profile (masjid_id, ${columns}, updated_at) VALUES ('$M', ${values}, 1)`;
const reminder = (columns: string, values: string) => `INSERT INTO reminder_pref (masjid_id, alert, updated_at, ${columns}) VALUES ('$M', 'a', 1, ${values})`;
const ramadan = (columns: string, values: string) => `INSERT INTO ramadan_pref (masjid_id, updated_at, ${columns}) VALUES ('$M', 1, ${values})`;

it.each([
  "UPDATE masjid SET hijri_offset = 4",
  "UPDATE masjid SET hijri_advance_at_maghrib = 2",
  "UPDATE masjid SET deleted_at = 1", // active, and not wiped
  "INSERT INTO app_state (id, updated_at) VALUES (2, 1)",
  "UPDATE app_state SET ramadan_preview = 2",
  "UPDATE app_state SET active_masjid_id = 'nope'",
  override('o', 'noon', 1),
  override('o', 'fajr', 2160),
  rule('r', 'sunrise', 'gap', 'NULL'),
  rule('r', 'fajr', 'sometimes', '1'),
  rule('r', 'fajr', 'fixed', 'NULL'),
  rule('r', 'fajr', 'gap', '-1'),
  profile('user_asr', "'x'"),
  profile('user_high_lat', "'x'"),
  profile('user_polar', "'x'"),
  profile('user_isha_mode', "'angle'"),
  profile('user_isha_angle', '17'),
  profile('fitted_at', '1'),
  "INSERT INTO adhan_offset VALUES ('$M', '2026-11-01', 'noon', 0, 1)",
  "INSERT INTO scan_import VALUES ('i', '$M', 'yearly', NULL, 1, 1, NULL)",
  "INSERT INTO scan_import VALUES ('i', 'nope', 'daily', NULL, 1, 1, NULL)",
  "INSERT INTO scan_photo VALUES ('p', 'nope', 0, 'f', 1, NULL)",
  "INSERT INTO scan_draft VALUES ('nope', 'not json', 1)",
  reminder('enabled', '2'),
  reminder('enabled, lead_min', '1, 31'),
  reminder('enabled, sound', "1, 'x'"),
  reminder('enabled, sound', "1, 'custom'"),
  "INSERT INTO sound VALUES ('s', 't', 'f', 0, NULL, NULL, 0, 1, NULL)",
  "INSERT INTO scheduled_alert VALUES ('a', '$M', 1, 'h', 'done')",
  ramadan('suhoor_before_fajr_min', '61'),
  ramadan('rakats', '12'),
  ramadan('taraweeh_kind', "'fixed'"),
  ramadan('taraweeh_kind, taraweeh_min', "'after_isha', 361"),
])('refuses: %s', async (statement) => {
  await expect(run(statement.replaceAll('$M', m))).rejects.toThrow(ConstraintError);
});

it('allows one live row per date, field and prayer', async () => {
  await run(override('o1', 'fajr', 301).replace('$M', m));
  await expect(run(override('o2', 'fajr', 302).replace('$M', m))).rejects.toThrow(ConstraintError);
  await run(rule('r1', 'fajr', 'gap', 'NULL').replace('$M', m));
  await expect(run(rule('r2', 'fajr', 'gap', '5').replace('$M', m))).rejects.toThrow(ConstraintError);
  await store.saveDays(m, [day('2026-11-01')]);
  await expect(run(`INSERT INTO timetable_day SELECT 'dup', masjid_id, service_date, source, import_id, fajr_min, sunrise_min,
    dhuhr_min, asr_min, maghrib_min, isha_min, fajr_iqama_min, dhuhr_iqama_min, asr_iqama_min, maghrib_iqama_min,
    isha_iqama_min, khutbah_min, jumuah_salah_min, accepted_warnings, estimated_adhans, confirmed_at, created_at,
    updated_at, deleted_at, from_estimate FROM timetable_day`)).rejects.toThrow(ConstraintError);
});
