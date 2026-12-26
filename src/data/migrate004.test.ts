/// <reference types="jest" />
import { migrate } from './migrate';
import { MIGRATIONS } from './migrations';
import { openNodeDriver } from './nodeDriver';
import { open, tempDir } from './testSupport';

const dir = tempDir();
afterAll(() => dir.remove());

it('erases what an earlier delete left behind, and touches nothing else', async () => {
  const path = dir.file('v3.db');
  const old = openNodeDriver(path);
  await migrate(old, MIGRATIONS.slice(0, 3));
  const day = (id: string, masjid: string, gone: string, scan = 'NULL') => `INSERT INTO timetable_day (id, masjid_id, service_date, source, import_id,
    fajr_min, sunrise_min, dhuhr_min, asr_min, maghrib_min, isha_min, confirmed_at, created_at, updated_at, deleted_at)
    VALUES ('${id}', '${masjid}', '2026-11-01', 'manual', ${scan}, 300, 370, 730, 930, 1090, 1160, 1, 1, 1, ${gone});`;
  await old.read((c) => c.exec(`
    INSERT INTO masjid (id, created_at, updated_at, deleted_at) VALUES ('gone', 1, 2, 2);
    INSERT INTO masjid (id, name, timezone, created_at, updated_at) VALUES ('kept', 'Kept', 'Asia/Kolkata', 1, 1);
    INSERT INTO scan_import VALUES ('i', 'gone', 'daily', NULL, 1, 1, 2);
    INSERT INTO scan_photo VALUES ('p', 'i', 0, 'photo.jpg', 1, 2);
    INSERT INTO reminder_pref (masjid_id, alert, enabled, updated_at) VALUES ('gone', 'fajr.adhan', 0, 1);
    ${day('a', 'gone', '2', "'i'")}
    ${day('b', 'kept', 'NULL')}
  `));
  await old.close();

  const store = await open(path);
  const rows = (table: string) => store.driver.read((c) => c.all(`SELECT * FROM ${table}`));
  for (const table of ['scan_import', 'scan_photo', 'reminder_pref']) expect(await rows(table)).toEqual([]);
  expect((await rows('masjid')).length).toBe(1);
  expect((await rows('timetable_day')).length).toBe(1);
  expect(await store.history('kept')).toHaveLength(1);
  await store.close();
});
