/// <reference types="jest" />
import { migrate } from './migrate';
import { MIGRATIONS } from './migrations';
import { openNodeDriver } from './nodeDriver';
import type { SqlDriver } from './driver';

const rows = (d: SqlDriver, sql: string) => d.read((c) => c.all(sql));

it('widens the Hijri range and keeps every row and trigger', async () => {
  const d = openNodeDriver(':memory:');
  await migrate(d, MIGRATIONS.slice(0, 5));
  await d.read((c) => c.exec(`
    INSERT INTO masjid (id, name, timezone, hijri_offset, notes, created_at, updated_at) VALUES ('m1', 'Noor', 'Asia/Kolkata', -2, 'side gate', 10, 20);
    UPDATE app_state SET active_masjid_id = 'm1';
    INSERT INTO timetable_day (id, masjid_id, service_date, source, fajr_min, sunrise_min, dhuhr_min, asr_min, maghrib_min, isha_min, confirmed_at, created_at, updated_at)
      VALUES ('d1', 'm1', '2026-12-24', 'manual', 300, 370, 750, 960, 1130, 1210, 1, 1, 1);
    INSERT INTO calc_profile (masjid_id, user_ramadan_isha, updated_at) VALUES ('m1', 1, 1);
    INSERT INTO fast_log VALUES ('2026-02-20', 1, 1);
  `));
  const all = async () => Promise.all(['masjid', 'app_state', 'timetable_day', 'calc_profile', 'fast_log'].map((t) => rows(d, `SELECT * FROM ${t}`))
    .concat(rows(d, "SELECT name FROM sqlite_master WHERE type IN ('index','trigger') ORDER BY name")));
  const before = await all();
  await expect(rows(d, 'UPDATE masjid SET hijri_offset = 3 RETURNING id')).rejects.toThrow();
  await migrate(d, MIGRATIONS.slice(0, 6));
  expect(await all()).toEqual(before);
  expect(await rows(d, 'PRAGMA foreign_key_check')).toEqual([]);
  expect(await rows(d, 'UPDATE masjid SET hijri_offset = 3 RETURNING hijri_offset')).toEqual([{ hijri_offset: 3 }]);
  await expect(rows(d, 'UPDATE masjid SET hijri_offset = 4 RETURNING id')).rejects.toThrow();
  await expect(rows(d, "UPDATE masjid SET deleted_at = 1 WHERE id = 'm1' RETURNING id")).rejects.toThrow();
});
