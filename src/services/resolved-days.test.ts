import { engine } from '@/core/engine';
import { appStore, day, details, freshStore, unplaced } from '@/screens/testing';

import { loadTimes, resolveDays } from './resolved-days';

let id: string;
beforeEach(async () => {
  id = (await (await freshStore()).createMasjid(details())).id;
  await appStore().saveDays(id, [day('2026-12-22')]);
});
afterEach(async () => {
  jest.restoreAllMocks();
  await appStore().close();
});

test('dates in a row, saved ones as saved and the rest estimated from them', async () => {
  const days = await resolveDays(appStore(), id, '2026-12-22', 3);
  expect(days.map((d) => d.date)).toEqual(['2026-12-22', '2026-12-23', '2026-12-24']);
  expect(days.map((d) => d.adhan.dhuhr?.from.kind)).toEqual(['confirmed', 'estimate', 'estimate']);
  expect(days[1]?.iqama.dhuhr?.from).toMatchObject({ kind: 'estimate', from: ['2026-12-22'] });
});

test('the fit is made once, survives rules and one-day changes, and is made again when a date is saved', async () => {
  const fit = jest.spyOn(engine, 'fit');
  const first = await loadTimes(appStore(), id);
  expect(await loadTimes(appStore(), id)).toBe(first);
  await appStore().setIqamaRule(id, 'isha', { kind: 'fixed', at: 1200 });
  await appStore().setOverrides(id, '2026-12-23', { asr: 830 });
  const second = await loadTimes(appStore(), id);
  expect(second.on('2026-12-23')).toMatchObject({ iqama: { isha: { at: 1200 } }, adhan: { asr: { at: 830, from: { kind: 'override' } } } });
  expect(fit).toHaveBeenCalledTimes(1);
  await appStore().saveDays(id, [day('2026-12-23')]);
  expect((await loadTimes(appStore(), id)).on('2026-12-23').adhan.dhuhr?.from.kind).toBe('confirmed');
  expect(fit).toHaveBeenCalledTimes(2);
});

test('trying out changes, and the guess for a saved date, leave everything as it was', async () => {
  const times = await loadTimes(appStore(), id);
  const before = JSON.stringify(times.facts);
  expect(times.withChanges('2026-12-22', { maghrib: 960 }).adhan.maghrib).toMatchObject({ at: 960, from: { kind: 'override' } });
  expect(times.guess('2026-12-22').adhan.maghrib?.from.kind).toBe('calculated');
  expect(times.on('2026-12-22').adhan.maghrib).toMatchObject({ at: 956, from: { kind: 'confirmed' } });
  expect(JSON.stringify(times.facts)).toBe(before);
  expect(await appStore().overridesFor(id, '2026-12-22')).toEqual({});
});

test('without a location an unsaved date has no times', async () => {
  const other = await appStore().createMasjid(details({ name: 'Al-Huda', ...unplaced }));
  await appStore().saveDays(other.id, [day('2026-12-22')]);
  const [saved, blank] = await resolveDays(appStore(), other.id, '2026-12-22', 2);
  expect(saved?.adhan.fajr?.at).toBe(375);
  expect(Object.values(blank!.adhan)).toEqual([null, null, null, null, null, null]);
});
