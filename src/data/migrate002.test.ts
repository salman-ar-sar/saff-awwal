/// <reference types="jest" />
/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { migrate, prepareDatabase } from './migrate';
import { MIGRATIONS } from './migrations';
import { openNodeDriver } from './nodeDriver';
import type { SqlDriver } from './driver';
import { details, open, tempDir } from './testSupport';

const dir = tempDir();
afterAll(() => dir.remove());

const all = <T = Record<string, unknown>>(d: SqlDriver, sql: string) => d.read((c) => c.all<T>(sql));
const exec = (d: SqlDriver, sql: string) => d.read((c) => c.exec(sql));

const TABLES = [
  'masjid', 'app_state', 'calc_profile', 'timetable_day', 'day_override', 'iqama_rule', 'adhan_offset',
  'scan_import', 'scan_photo', 'scan_draft', 'reminder_pref', 'sound', 'ramadan_pref', 'scheduled_alert',
];
const snapshot = async (d: SqlDriver) => {
  const out: Record<string, unknown[]> = {};
  for (const t of TABLES) out[t] = await all(d, `SELECT * FROM ${t} ORDER BY rowid`);
  return out;
};
/** Triggers and indexes, ignoring layout. */
const extras = (d: SqlDriver) =>
  all<{ type: string; name: string; sql: string | null }>(
    d, "SELECT type, name, sql FROM sqlite_master WHERE type IN ('index','trigger') ORDER BY type, name");

/** A version 1 file as an installed app would hold it: a masjid, days, settings and a deleted masjid. */
async function version1(path: string): Promise<SqlDriver> {
  const d = openNodeDriver(path);
  await migrate(d, MIGRATIONS.slice(0, 1));
  await exec(d, `
    INSERT INTO masjid (id, name, name_ar, city, country, timezone, latitude, longitude, location_source, notes,
      hijri_offset, hijri_advance_at_maghrib, created_at, updated_at)
      VALUES ('m1', 'Masjid Noor', 'مسجد النور', 'Vadakara', 'India', 'Asia/Kolkata', 11.60801, 75.59102, 'gps', 'side gate', 1, 0, 10, 20);
    INSERT INTO masjid (id, created_at, updated_at, deleted_at) VALUES ('gone', 1, 2, 2);
    UPDATE app_state SET active_masjid_id = 'm1', theme = 'dark', time_format = '24h', language = 'ar', updated_at = 30;
    INSERT INTO timetable_day (id, masjid_id, service_date, source, fajr_min, sunrise_min, dhuhr_min, asr_min, maghrib_min,
      isha_min, isha_iqama_min, estimated_adhans, confirmed_at, created_at, updated_at)
      VALUES ('d1', 'm1', '2026-12-24', 'manual', 300, 370, 750, 960, 1130, 1210, 1225, '["fajr"]', 1, 1, 1),
             ('d2', 'm1', '2026-12-25', 'copy', 301, 371, 751, 961, 1131, 1211, NULL, '[]', 1, 1, 1);
    INSERT INTO timetable_day (id, masjid_id, service_date, source, fajr_min, sunrise_min, dhuhr_min, asr_min, maghrib_min,
      isha_min, confirmed_at, created_at, updated_at, deleted_at)
      VALUES ('d0', 'gone', '2026-12-25', 'manual', 300, 370, 750, 960, 1130, 1210, 1, 1, 2, 2);
    INSERT INTO calc_profile (masjid_id, user_asr, updated_at) VALUES ('m1', 'hanafi', 1);
    INSERT INTO day_override (id, masjid_id, service_date, field, value_min, created_at, updated_at)
      VALUES ('o1', 'm1', '2026-12-25', 'dhuhrIqama', 760, 1, 1);
    INSERT INTO iqama_rule (id, masjid_id, prayer, kind, value_min, created_at, updated_at) VALUES ('r1', 'm1', 'isha', 'gap', 15, 1, 1);
    INSERT INTO ramadan_pref (masjid_id, rakats, updated_at) VALUES ('m1', 20, 1);
    INSERT INTO reminder_pref (masjid_id, alert, enabled, updated_at) VALUES ('m1', 'fajr.adhan', 1, 1);
  `);
  return d;
}

const M = (id: string, lat: string, lon: string, source: string) =>
  `INSERT INTO masjid (id, name, timezone, latitude, longitude, location_source, created_at, updated_at)
   VALUES ('${id}', 'A', 'Asia/Kolkata', ${lat}, ${lon}, ${source}, 1, 1)`;

it('keeps every row, trigger and index of a version 1 database, with foreign keys intact', async () => {
  const d = await version1(dir.file('v1.db'));
  const before = await snapshot(d);
  const beforeExtras = await extras(d);
  await migrate(d, MIGRATIONS.slice(0, 2));

  expect(await all(d, 'PRAGMA user_version')).toEqual([{ user_version: 2 }]);
  expect(await snapshot(d)).toEqual(before);
  expect(await extras(d)).toEqual(beforeExtras);
  expect(await all(d, 'PRAGMA foreign_keys')).toEqual([{ foreign_keys: 1 }]);
  expect(await all(d, 'PRAGMA foreign_key_check')).toEqual([]);
  expect(await all(d, 'PRAGMA integrity_check')).toEqual([{ integrity_check: 'ok' }]);
  for (const t of ['timetable_day', 'calc_profile', 'app_state', 'day_override']) {
    const targets = await all<{ table: string }>(d, `PRAGMA foreign_key_list(${t})`);
    expect(targets.map((f) => f.table)).toContain('masjid');
  }
  // Foreign keys and both triggers still act.
  await expect(exec(d, "INSERT INTO calc_profile (masjid_id, updated_at) VALUES ('nobody', 1)")).rejects.toThrow(/constraint/i);
  await expect(exec(d, "UPDATE masjid SET deleted_at = 9 WHERE id = 'm1'")).rejects.toThrow(/another active/);
  await expect(exec(d, "UPDATE app_state SET active_masjid_id = 'gone'")).rejects.toThrow(/not live/);
  await d.close();
});

it('allows no location after migrating, but never half of one', async () => {
  const d = await version1(dir.file('checks.db'));
  await expect(exec(d, M('n', 'NULL', 'NULL', 'NULL'))).rejects.toThrow(/constraint/i);
  await prepareDatabase(d);
  await exec(d, M('none', 'NULL', 'NULL', 'NULL'));
  await exec(d, M('city', '11.6', '75.5', "'city'"));
  await exec(d, M('maps', '11.6', '75.5', "'maps'"));
  for (const [lat, lon, source] of [
    ['11.6', 'NULL', "'manual'"], ['NULL', '75.5', "'manual'"], ['11.6', '75.5', 'NULL'], ['NULL', 'NULL', "'city'"],
    ['11.6', '75.5', "'guess'"], ['91', '75.5', "'gps'"],
  ] as const) {
    await expect(exec(d, M('bad', lat, lon, source))).rejects.toThrow(/constraint/i);
  }
  await expect(exec(d, "UPDATE masjid SET timezone = NULL WHERE id = 'none'")).rejects.toThrow(/constraint/i);
  await d.close();
});

it('leaves the file at version 1 and usable if a row would be left pointing nowhere', async () => {
  const d = await version1(dir.file('orphan.db'));
  await exec(d, "PRAGMA foreign_keys = OFF; INSERT INTO calc_profile (masjid_id, updated_at) VALUES ('nobody', 1); PRAGMA foreign_keys = ON");
  await expect(migrate(d)).rejects.toThrow(/foreign key/i);
  expect(await all(d, 'PRAGMA user_version')).toEqual([{ user_version: 1 }]);
  expect(await all(d, 'PRAGMA foreign_keys')).toEqual([{ foreign_keys: 1 }]);
  expect(await all(d, "SELECT name FROM sqlite_master WHERE name = 'masjid_new'")).toEqual([]);
  await d.close();
});

it('docs/m0/schema.sql describes the migrated database', async () => {
  const migrated = openNodeDriver(':memory:');
  await migrate(migrated);
  const documented = openNodeDriver(':memory:');
  await exec(documented, readFileSync(join(__dirname, '../../docs/m0/schema.sql'), 'utf8'));
  const shape = async (d: SqlDriver) =>
    (await all<{ name: string; sql: string }>(d, 'SELECT name, sql FROM sqlite_master WHERE sql IS NOT NULL ORDER BY name'))
      .map((r) => `${r.name}: ${r.sql.replace(/--[^\n]*/g, '').replace(/"/g, '').replace(/\s+/g, '')}`);
  expect(await shape(migrated)).toEqual(await shape(documented));
  await migrated.close();
  await documented.close();
});

it('stores a masjid with no location, and adds or removes one later', async () => {
  const store = await open();
  const none = { latitude: null, longitude: null, locationSource: null };
  const made = await store.createMasjid(details(none));
  expect(made).toMatchObject(none);
  expect(await store.updateMasjid(made.id, { latitude: 1, longitude: 2, locationSource: 'maps' })).toMatchObject({ latitude: 1, locationSource: 'maps' });
  expect(await store.updateMasjid(made.id, none)).toMatchObject(none);
  await expect(store.updateMasjid(made.id, { latitude: 1 })).rejects.toMatchObject({ code: 'constraint' });
  await store.close();
});
