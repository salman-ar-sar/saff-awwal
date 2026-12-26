import type { AdhanEvent, ConfirmedDay, MasjidFacts, WallMinutes } from '../types';

/** Test helpers. */
export const EVENTS: readonly AdhanEvent[] = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'];
export type Row = (string | null)[]; // date, then the six times

export const hm = (t: string): WallMinutes => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)) + (t.endsWith('+1') ? 1440 : 0);

/** A saved day from a published row. A hole is marked as filled in by the app, so nothing learns from it. */
export function dayOf(row: Row, more: Partial<ConfirmedDay> = {}): ConfirmedDay {
  const adhan = Object.fromEntries(EVENTS.map((e, i) => [e, row[i + 1] ? hm(row[i + 1]!) : 0])) as ConfirmedDay['adhan'];
  return { date: row[0]!, source: 'manual', adhan, iqama: {}, estimatedAdhans: EVENTS.filter((_, i) => !row[i + 1]), ...more };
}

export function factsOf(more: Partial<MasjidFacts> & { timezone: string }): MasjidFacts {
  return {
    id: 'm', lat: null, lon: null, country: null, hijri: { offset: 0, advanceAtMaghrib: true },
    ramadan: { suhoorBeforeFajr: 0, taraweeh: null, preview: false }, choices: {}, follows: null, history: [], overrides: [], iqamaRules: {}, ...more,
  };
}
