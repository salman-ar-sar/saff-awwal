/// <reference types="jest" />
import { day, details, open } from './testSupport';

it('keeps a photo as long as a day needs it, and forgets it with the last one', async () => {
  const store = await open();
  const a = (await store.createMasjid(details())).id;
  const b = (await store.createMasjid(details({ name: 'Other' }))).id;
  const scanned = (date: string, photo: string) => day(date, { source: 'daily_scan', ifExists: 'replace', photo });

  await store.saveDays(a, [scanned('2026-12-22', 'one.jpg')]);
  expect(await store.getDay(a, '2026-12-22')).toMatchObject({ source: 'daily_scan', photo: 'one.jpg' });
  expect((await store.history(a))[0]!.photo).toBe('one.jpg');
  expect((await store.nearestDay(a, '2026-12-23'))!.photo).toBe('one.jpg');

  // Saved again with its photo after a correction, then with another, then typed by hand.
  await store.saveDays(a, [scanned('2026-12-22', 'one.jpg')]);
  expect(await store.photoFiles()).toEqual(['one.jpg']);
  await store.saveDays(a, [scanned('2026-12-22', 'two.jpg')]);
  expect(await store.photoFiles()).toEqual(['two.jpg']);
  await store.saveDays(a, [scanned('2026-12-23', 'two.jpg')]);
  await store.saveDays(a, [day('2026-12-22', { ifExists: 'replace' })]);
  expect((await store.getDay(a, '2026-12-22'))!.photo).toBeNull();
  expect(await store.photoFiles()).toEqual(['two.jpg']);
  await store.saveDays(a, [day('2026-12-23', { ifExists: 'skip' })]);
  expect(await store.photoFiles()).toEqual(['two.jpg']);
  await store.deleteDay(a, '2026-12-23');
  expect(await store.photoFiles()).toEqual([]);

  // Deleting a masjid forgets its photos, and only its own.
  await store.saveDays(a, [scanned('2026-12-24', 'three.jpg')]);
  await store.saveDays(b, [scanned('2026-12-24', 'four.jpg')]);
  await store.deleteMasjid(a, b);
  expect(await store.photoFiles()).toEqual(['four.jpg']);
  await store.close();
});
