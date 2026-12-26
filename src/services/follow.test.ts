import { readFileSync } from 'node:fs';
import type { PrintedDay } from '@/core/engine';
import type { AdhanEvent } from '@/core/types';
import type { TestStore } from '@/data/testing';
import { day, details, open } from '@/data/testSupport';

import { follow, followOffer } from './follow';
import { loadTimes } from './resolved-days';

const EVENTS: readonly AdhanEvent[] = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'];
const { rows } = JSON.parse(readFileSync('src/core/monthly/fixtures/malayalam.truth.json', 'utf8')) as { rows: Record<string, number[]> };
/** A real December calendar, with Iqamas: Isha's changes on the 20th, Asr's every few days. */
const page = Object.entries(rows).map(([date, times], i): PrintedDay => {
  const adhan = Object.fromEntries(EVENTS.map((e, n) => [e, times[n]])) as Record<AdhanEvent, number>;
  return { date, adhan, iqama: { fajr: adhan.fajr + 25, isha: i < 19 ? 1185 : 1200, asr: 960 + 5 * Math.floor(i / 5) } };
});

let store: TestStore, id: string;
beforeEach(async () => {
  store = await open();
  id = (await store.createMasjid(details({ timezone: 'Asia/Kolkata', country: 'IN', latitude: 11.1, longitude: 75.9, locationSource: 'maps' }))).id;
});
afterEach(() => store.close());

it('saves the method and the Iqamas, and no day', async () => {
  const { adhan, iqama } = page[24]!;
  await store.saveDays(id, [day('2026-12-25', { adhan: adhan as Record<AdhanEvent, number>, iqama: { fajr: iqama.fajr!, isha: iqama.isha! } })]);
  await store.setOverrides(id, '2026-12-26', { asrIqama: 999 });
  const facts = await store.facts(id);
  const offer = followOffer(facts, page)!;
  expect(offer.match).toMatchObject({ method: 'karachi', dates: 31 });
  expect(offer.iqamas.changing).toEqual(['asr']);
  await follow(store, facts, offer, '2026-12-15');

  const after = await store.facts(id);
  expect(after.history.map((d) => d.date)).toEqual(['2026-12-25']);
  expect(after.iqamaRules).toEqual({ fajr: { kind: 'gap', minutes: 25 }, isha: { kind: 'fixed', at: 1200 } });
  const on = (date: string) => after.overrides.filter((o) => o.date === date).map((o) => [o.field, o.at]);
  expect(on('2026-12-14')).toEqual([]); // over
  expect(on('2026-12-15')).toEqual([['asrIqama', 970], ['ishaIqama', 1185]]);
  expect(on('2026-12-20')).toEqual([['asrIqama', 975]]);
  expect(on('2026-12-25')).toEqual([]); // saved before
  expect(on('2026-12-26')).toEqual([['asrIqama', 999]]); // changed before

  const later = (await loadTimes(store, id)).on('2027-01-04');
  expect(later.adhan.maghrib!.from.kind).toBe('rule');
  expect(later.iqama.isha).toMatchObject({ at: 1200, from: { kind: 'rule' } });
  // Nobody can say what Asr's will be: only the saved day's gap is left, and that is an estimate.
  expect(later.iqama.asr?.from.kind ?? 'none').not.toBe('rule');
});

it('offers nothing for times that no method gives', async () => {
  const facts = await store.facts(id);
  expect(followOffer(facts, page.map((d) => ({ ...d, adhan: { ...d.adhan, isha: d.adhan.isha! + 10 } })))).toBeNull();
});

it('takes daily boards as evidence, and one that disagrees as evidence against', async () => {
  const board = (i: number, more = {}) => day(page[i]!.date, { adhan: page[i]!.adhan as Record<AdhanEvent, number>, iqama: {}, khutbah: undefined, ...more });
  await store.saveDays(id, [0, 3, 6, 9, 12, 15].map((i) => board(i)));
  expect(followOffer(await store.facts(id))).toBeNull(); // six
  await store.saveDays(id, [board(18, { fromEstimate: ['fajr'] })]);
  expect(followOffer(await store.facts(id))).toBeNull(); // a Fajr of the app's own does not count
  await store.saveDays(id, [board(18, { ifExists: 'replace' })]);
  const facts = await store.facts(id);
  expect(followOffer(facts)?.match).toMatchObject({ method: 'karachi', dates: 7 });
  await store.saveDays(id, [day('2026-11-20', { adhan: { ...page[0]!.adhan, isha: 1175 } as Record<AdhanEvent, number>, iqama: {} })]);
  expect(followOffer(await store.facts(id), page)).toBeNull();
});
