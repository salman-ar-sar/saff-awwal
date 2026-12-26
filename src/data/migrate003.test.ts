/// <reference types="jest" />
/// <reference types="node" />
import { createHash } from 'node:crypto';

import { migrate } from './migrate';
import { MIGRATIONS } from './migrations';
import { openNodeDriver } from './nodeDriver';
import { open, tempDir } from './testSupport';

const dir = tempDir();
afterAll(() => dir.remove());

it('migration 2, which installed apps have run, is never edited', () => {
  expect(createHash('sha256').update(MIGRATIONS[1]!.sql).digest('hex')).toBe('2856f82a348bdfc4888d5c55f40dca29d7ed90a848a8a5ef6dc65b866a992911');
});

it('gives a version 2 phone the front row, and keeps its other settings', async () => {
  const path = dir.file('v2.db');
  const old = openNodeDriver(path);
  await migrate(old, MIGRATIONS.slice(0, 2));
  await old.read((c) => c.exec("UPDATE app_state SET theme = 'dark', time_format = '24h', language = 'ar', updated_at = 30"));
  await old.close();

  const store = await open(path);
  expect(await store.settings()).toEqual({ activeMasjidId: null, theme: 'dark', timeFormat: '24h', language: 'ar', homeView: 'front_row', ramadanPreview: false });
  expect(await store.updateSettings({ homeView: 'day_line' })).toMatchObject({ homeView: 'day_line', theme: 'dark' });
  await store.close();

  const again = await open(path);
  expect((await again.settings()).homeView).toBe('day_line');
  await again.close();
});
