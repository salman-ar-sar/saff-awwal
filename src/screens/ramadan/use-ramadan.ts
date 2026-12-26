import { isGuess } from '@/core/next';
import { hijriMonth, toHijri } from '@/core/hijri';
import type { ResolvedDay, ServiceDate, Timed } from '@/core/types';
import { zone } from '@/core/zone';
import type { Masjid } from '@/data/contract';
import { useStoreQuery, type Query } from '@/hooks/store-provider';
import { useNow } from '@/hooks/use-now';
import { useResolvedDays } from '@/hooks/use-resolved-days';

export interface NextEvent {
  kind: 'suhoor' | 'iftar';
  date: ServiceDate;
  time: Timed;
  estimated: boolean;
  /** Whole minutes left, counting a started one. */
  minutes: number;
}

export interface Ramadan {
  today: ServiceDate;
  /** It is Ramadan, or the evening it starts. */
  active: boolean;
  preview: boolean;
  /** The date whose times are shown: today, or tomorrow from Maghrib on the eve of Ramadan. */
  day: ResolvedDay;
  /** The date whose evening holds the coming Taraweeh: today, also when `day` is already tomorrow. */
  evening: ResolvedDay;
  next: NextEvent | null;
}

export const inRamadan = (day: ResolvedDay) => day.hijri?.month === 9;

/** How long into Shawwal the month just ended stays on screen, so its last fasts can still be ticked. */
const AFTERWARDS = 10;

/** This Ramadan, the one just ended or the next one, by the masjid's calendar. Null outside the bundled Hijri table. */
export function ramadanOf(today: ServiceDate, offset: number): { year: number; dates: ServiceDate[] } | null {
  const now = toHijri(today, offset);
  if (!now) return null;
  const over = now.month > 10 || (now.month === 10 && now.day > AFTERWARDS);
  const year = over ? now.year + 1 : now.year;
  const dates = hijriMonth(year, 9, offset);
  return dates && { year, dates };
}

export function useRamadan(masjid: Masjid): Query<Ramadan> {
  const now = useNow();
  const today = zone.today(masjid.timezone, now);
  // Yesterday too: far north, its Maghrib can fall after midnight.
  const days = useResolvedDays(masjid.id, zone.addDays(today, -1), 3);
  const settings = useStoreQuery('ramadan:settings', (s) => s.settings());
  if (days.status !== 'ready') return days;
  if (settings.status !== 'ready') return settings;
  const [, current, tomorrow] = days.data as [ResolvedDay, ResolvedDay, ResolvedDay];
  const maghrib = current.adhan.maghrib;
  const eve = !inRamadan(current) && inRamadan(tomorrow) && maghrib !== null && now >= maghrib.instant;
  const active = inRamadan(current) || eve;

  const [next = null] = days.data
    .filter((d) => !active || inRamadan(d)) // a preview must not count down to a Suhoor on Eid
    .flatMap((d) => ([['suhoor', d.ramadan?.suhoorEnds], ['iftar', d.ramadan?.iftar]] as const).flatMap(([kind, time]) =>
      time && time.instant > now
        ? [{ kind, date: d.date, time, estimated: isGuess(time), minutes: Math.ceil((time.instant - now) / 60_000) }]
        : []))
    .sort((a, b) => a.time.instant - b.time.instant);

  return {
    status: 'ready', retry: days.retry,
    data: { today, active, preview: settings.data.ramadanPreview ?? false, day: eve ? tomorrow : current, evening: current, next },
  };
}
