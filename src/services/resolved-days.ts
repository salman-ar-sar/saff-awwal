import { engine } from '@/core/engine';
import type { AdhanEvent, DayField, Fit, MasjidFacts, OverrideField, PrayerEngine, ResolvedDay, ServiceDate, Timed, Uuid, WallMinutes } from '@/core/types';
import { zone } from '@/core/zone';
import type { MasjidStore } from '@/data/contract';

/** Times that replace the usual ones on one date only. */
export type DayChanges = Partial<Record<OverrideField, WallMinutes>>;

/** One masjid's times, worked out from everything saved for it. Facts and fit are shared: never change them in place. */
export interface MasjidTimes {
  facts: MasjidFacts;
  fit: Fit;
  on(date: ServiceDate): ResolvedDay;
  isSaved(date: ServiceDate): boolean;
  changesOn(date: ServiceDate): DayChanges;
  /** The date as it would be with exactly these one-day changes. Saves nothing. */
  withChanges(date: ServiceDate, changes: DayChanges): ResolvedDay;
  /** What the app would say if this date had not been saved or changed. */
  guess(date: ServiceDate): ResolvedDay;
  /**
   * The Iqamas and Friday times that go with Adhans the masjid has printed for a date, from its saved days and its rules.
   * Only a gap or a clock time is needed for that, so it also works without a location.
   */
  iqamasFor(date: ServiceDate, adhans: Partial<Record<AdhanEvent, WallMinutes>>): Partial<Record<DayField, { at: WallMinutes; from: ServiceDate[] }>>;
  suggestions(): ReturnType<PrayerEngine['suggestFixedIqama']>;
}

const PRAYERS = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'] as const;

function timesFrom(facts: MasjidFacts, fit: Fit): MasjidTimes {
  const otherChanges = (date: ServiceDate) => facts.overrides.filter((o) => o.date !== date);
  const guesses = new Map<ServiceDate, ResolvedDay>();
  const guess = (date: ServiceDate): ResolvedDay => {
    const without = { ...facts, history: facts.history.filter((d) => d.date !== date), overrides: otherChanges(date) };
    // A fit that has learned from the date would only repeat what was saved for it.
    return engine.resolve(without, without.history.length === facts.history.length ? fit : engine.fit(without), date);
  };
  const iqamas = new Map<string, ReturnType<MasjidTimes['iqamasFor']>>();
  const iqamasFor: MasjidTimes['iqamasFor'] = (date, adhans) => {
    const saved = facts.history.find((d) => d.date === date);
    const given = (Object.entries(adhans) as [AdhanEvent, WallMinutes][]).map(([field, at]) => ({ date, field, at }));
    // Every Adhan that is used is given, so where the masjid is plays no part.
    const without = { ...facts, lat: facts.lat ?? 0, lon: facts.lon ?? 0, history: facts.history.filter((d) => d.date !== date), overrides: given };
    const day = engine.resolve(without, fit, date);
    const out: ReturnType<MasjidTimes['iqamasFor']> = {};
    const from = (time: Timed) => (time.from.kind === 'estimate' ? time.from.from : []);
    for (const p of PRAYERS) {
      const adhan = adhans[p], own = saved?.iqama[p], found = day.iqama[p];
      if (adhan === undefined) continue;
      if (own !== undefined && own >= adhan) out[`${p}Iqama`] = { at: own, from: [date] };
      else if (found) out[`${p}Iqama`] = { at: found.at, from: from(found) };
    }
    if (adhans.dhuhr === undefined || !day.jumuah) return out;
    for (const [field, own, found] of [['khutbah', saved?.khutbah, day.jumuah.khutbah], ['jumuahSalah', saved?.jumuahSalah, day.jumuah.salah]] as const) {
      if (own !== undefined) out[field] = { at: own, from: [date] };
      else if (found) out[field] = { at: found.at, from: from(found) };
    }
    return out;
  };
  return {
    facts, fit,
    on: (date) => engine.resolve(facts, fit, date),
    isSaved: (date) => facts.history.some((d) => d.date === date),
    changesOn: (date) => Object.fromEntries(facts.overrides.filter((o) => o.date === date).map((o) => [o.field, o.at])),
    withChanges: (date, changes) => {
      const added = (Object.entries(changes) as [OverrideField, WallMinutes | undefined][])
        .flatMap(([field, at]) => (at === undefined ? [] : [{ date, field, at }]));
      return engine.resolve({ ...facts, overrides: [...otherChanges(date), ...added] }, fit, date);
    },
    guess: (date) => {
      const known = guesses.get(date) ?? guess(date);
      guesses.set(date, known);
      return known;
    },
    // Every change to a timetable under review asks for all its days again, and few of them are different.
    iqamasFor: (date, adhans) => {
      const key = date + JSON.stringify(adhans), known = iqamas.get(key) ?? iqamasFor(date, adhans);
      iqamas.set(key, known);
      return known;
    },
    suggestions: () => engine.suggestFixedIqama(facts),
  };
}

/** What a fit depends on. A new rule or one-day change must not cost another fit, which can take a phone half a second. */
const fitKey = (f: MasjidFacts) => JSON.stringify([f.timezone, f.lat, f.lon, f.country, f.hijri.offset, f.choices, f.follows, f.history]);

interface Kept { facts: string; fit: string; times: MasjidTimes }
const kept = new WeakMap<MasjidStore, Map<Uuid, Kept>>();

/**
 * The one place that turns saved facts into times. The facts are read every time, so nothing here can be out of date;
 * the work done on them is kept while they stay the same.
 */
export async function loadTimes(store: MasjidStore, masjidId: Uuid): Promise<MasjidTimes> {
  const read = await store.facts(masjidId);
  let byMasjid = kept.get(store);
  if (!byMasjid) kept.set(store, (byMasjid = new Map()));
  const before = byMasjid.get(masjidId);
  const facts = JSON.stringify(read);
  if (before?.facts === facts) return before.times;
  const fit = fitKey(read);
  const times = timesFrom(read, before?.fit === fit ? before.times.fit : engine.fit(read));
  byMasjid.set(masjidId, { facts, fit, times });
  return times;
}

/** `count` dates in a row from `fromDate`, for reminders, Ramadan and widgets. */
export async function resolveDays(store: MasjidStore, masjidId: Uuid, fromDate: ServiceDate, count: number): Promise<ResolvedDay[]> {
  const times = await loadTimes(store, masjidId);
  return Array.from({ length: count }, (_, i) => times.on(zone.addDays(fromDate, i)));
}
