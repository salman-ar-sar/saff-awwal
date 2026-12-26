import type { DayLineRow } from '@/core/day-line';
import { isGuess, timeOf } from '@/core/next';
import type { Prayer, ResolvedDay, Timed } from '@/core/types';

const PRAYERS: readonly Prayer[] = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];

export interface Row extends DayLineRow { time: Timed; iqamaTime: Timed | null }

/** The day in time order. A prayer without an Adhan has no place on the line: see `unplaced`. */
export function rowsOf(day: ResolvedDay): Row[] {
  const rows = ([...PRAYERS, 'sunrise', 'khutbah', 'jumuahSalah'] as const).flatMap((field): Row[] => {
    const time = timeOf(day, field);
    if (!time) return [];
    const iqamaTime = field in day.iqama ? day.iqama[field as Prayer] : null;
    return [{ field, at: time.at, iqama: iqamaTime?.at, estimated: isGuess(time), time, iqamaTime }];
  });
  return rows.sort((a, b) => a.at - b.at);
}

export const unplaced = (day: ResolvedDay): Prayer[] => PRAYERS.filter((p) => day.adhan[p] === null);
