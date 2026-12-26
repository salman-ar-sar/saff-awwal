/// <reference types="node" />
/// <reference types="jest" />
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

import { ConstraintError, SchemaTooNewError } from './errors';
import { migrate } from './migrate';
import { MIGRATIONS } from './migrations';
import { openNodeDriver } from './nodeDriver';
import { details, open, tempDir } from './testSupport';

const LATEST = MIGRATIONS.length;

const dir = tempDir();
afterAll(() => dir.remove());

const pragma = async (path: string, name: string) => {
  const d = openNodeDriver(path);
  const [row] = await d.read((c) => c.all<Record<string, unknown>>(`PRAGMA ${name}`));
  await d.close();
  return Object.values(row!)[0];
};
const tables = async (path: string) => {
  const d = openNodeDriver(path);
  const rows = await d.read((c) => c.all<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name"));
  await d.close();
  return rows.map((r) => r.name);
};

it('migration 1, which installed apps have run, is never edited', () => {
  expect(createHash('sha256').update(MIGRATIONS[0]!.sql).digest('hex')).toBe('f0a7f1cc57301143e6c02060a33ffbe737631599e21341fdcc455b996e7fa166');
});

it('migrates an empty file, then reopens it without changing anything', async () => {
  const path = dir.file('fresh.db');
  const first = await open(path);
  await first.updateSettings({ theme: 'dark' });
  await first.close();
  expect(await pragma(path, 'user_version')).toBe(LATEST);
  expect(await pragma(path, 'journal_mode')).toBe('wal');
  const names = await tables(path);
  expect(names).toEqual(expect.arrayContaining(['masjid', 'app_state', 'timetable_day', 'day_override', 'scan_draft']));

  const second = await open(path);
  expect((await second.settings()).theme).toBe('dark'); // the seed did not run again
  expect(await second.driver.read((c) => c.all('SELECT id FROM app_state'))).toHaveLength(1);
  await second.close();
  expect(await tables(path)).toEqual(names);
});

it('turns foreign keys on for every connection', async () => {
  expect(await pragma(dir.file('fk.db'), 'foreign_keys')).toBe(1);
});

it('refuses a newer database and leaves the file exactly as it was', async () => {
  const path = dir.file('newer.db');
  const d = openNodeDriver(path);
  await d.read((c) => c.exec('CREATE TABLE future (x); INSERT INTO future VALUES (7); PRAGMA user_version = 99'));
  await d.close();
  const before = readFileSync(path);

  await expect(open(path)).rejects.toThrow(SchemaTooNewError);
  await expect(open(path)).rejects.toMatchObject({ code: 'schema_too_new', found: 99, supported: LATEST });
  expect(readFileSync(path).equals(before)).toBe(true);
});

it('keeps the old version and data when a later migration fails', async () => {
  const path = dir.file('failed.db');
  const store = await open(path);
  await store.createMasjid(details());
  const bad = [...MIGRATIONS, { version: LATEST + 1, sql: 'ALTER TABLE masjid ADD COLUMN extra TEXT; CREATE TABLE half (x); NOT SQL;' }];
  await expect(migrate(store.driver, bad)).rejects.toThrow(/syntax error/);
  await store.close();

  expect(await pragma(path, 'user_version')).toBe(LATEST);
  expect(await tables(path)).not.toContain('half');
  const again = await open(path);
  expect(await again.listMasjids()).toHaveLength(1);
  const columns = await again.driver.read((c) => c.all<{ name: string }>('PRAGMA table_info(masjid)'));
  expect(columns.map((c) => c.name)).not.toContain('extra');

  // The same step, fixed, applies on top of version 3.
  await migrate(again.driver, [...MIGRATIONS, { version: LATEST + 1, sql: 'ALTER TABLE masjid ADD COLUMN extra TEXT' }]);
  await again.close();
  expect(await pragma(path, 'user_version')).toBe(LATEST + 1);
});

it('leaves an empty file at version 0 when the first migration fails', async () => {
  const path = dir.file('first.db');
  const d = openNodeDriver(path);
  await expect(migrate(d, [{ ...MIGRATIONS[0]!, seed: 'INSERT INTO app_state (id) VALUES (2)' }])).rejects.toThrow(ConstraintError);
  await d.close();
  expect(await pragma(path, 'user_version')).toBe(0);
  expect(await tables(path)).toEqual([]);
});
