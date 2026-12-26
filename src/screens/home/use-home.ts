import { hijriAt } from '@/core/hijri';
import { findNext, hasTimes, type Next } from '@/core/next';
import type { HijriDate, ResolvedDay, Timed } from '@/core/types';
import { zone } from '@/core/zone';
import type { AppSettings, Masjid, StoredDay } from '@/data/contract';
import { useStoreQuery, type Query } from '@/hooks/store-provider';
import { useNow } from '@/hooks/use-now';
import type { Suggestion } from '@/screens/iqama/suggestion';
import { loadTimes } from '@/services/resolved-days';

export interface Home {
  masjid: Masjid;
  view: AppSettings['homeView'];
  now: number;
  next: Next;
  /** The day whose table is shown. It may hold no times at all. */
  day: ResolvedDay;
  /** Someone saved that day's times. */
  saved: boolean;
  /** As it is now, so it moves on at Maghrib where the masjid's settings say so. */
  hijri: HijriDate | null;
  todayMaghrib: number | null;
  /** The nearest saved date, to start from when there is nothing for the one asked for. */
  copy: StoredDay | null;
  suggestion: Suggestion | null;
  isPast: (time: Timed) => boolean;
}

/** Everything either Home view shows. */
export function useHome(masjid: Masjid): Query<Home> {
  const now = useNow();
  const { timezone, id } = masjid;
  const today = zone.today(timezone, now);
  const query = useStoreQuery(`home:${id}:${today}`, async (s) => {
    const [settings, times] = await Promise.all([s.settings(), loadTimes(s, id)]);
    const [yesterday, current, tomorrow] = [-1, 0, 1].map((by) => times.on(zone.addDays(today, by))) as [ResolvedDay, ResolvedDay, ResolvedDay];
    const wanted = !hasTimes(current) ? today : hasTimes(tomorrow) ? null : tomorrow.date;
    return {
      view: settings.homeView, days: { yesterday, today: current, tomorrow }, isSaved: times.isSaved,
      suggestion: times.suggestions()[0] ?? null, copy: wanted === null ? null : await s.nearestDay(id, wanted),
    };
  });
  if (query.status !== 'ready') return query;
  const { view, days, isSaved, suggestion, copy } = query.data;
  const next = findNext(days, now);
  const { day } = next;
  const settings = { offset: masjid.hijriOffset, advanceAtMaghrib: masjid.hijriAdvanceAtMaghrib };
  return {
    ...query,
    data: {
      masjid, view, now, next, day, saved: isSaved(day.date), copy, suggestion,
      hijri: hijriAt(day.date, now, day.adhan.maghrib?.instant ?? null, settings),
      todayMaghrib: days.today.adhan.maghrib?.instant ?? null,
      isPast: (time) => time.instant <= now,
    },
  };
}
