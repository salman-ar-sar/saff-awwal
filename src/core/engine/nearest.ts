import type { ServiceDate } from '../types';
import { dayNumber } from './sun';

const YEAR = 365.2425;
/** A year of age counts like a week of distance: a masjid may have changed something since. */
const YEAR_COST = 7;

export interface Dated { date: ServiceDate }
export interface Near<T> { item: T; away: number } // away: days, counting an earlier year by its season

const daysAway = (item: Dated, day: number): number => {
  const apart = Math.abs(dayNumber(item.date) - day);
  const years = Math.round(apart / YEAR);
  return years === 0 ? apart : Math.min(apart, Math.abs(apart - years * YEAR) + years * YEAR_COST);
};

/** The closest date, where the same season in another year also counts as close. A tie goes to the earlier date. */
export function nearestTo<T extends Dated>(items: readonly T[], date: ServiceDate): Near<T> | null {
  const day = dayNumber(date);
  let found: Near<T> | null = null;
  for (const item of items) {
    const away = daysAway(item, day);
    if (!found || away < found.away) found = { item, away };
  }
  return found;
}

/**
 * What to take a value from: the dates either side with their weights, or one date. `items` must be in date order.
 * One date is used at the ends of the history, and when an earlier year was closer to this season than either side.
 */
export function sourcesFor<T extends Dated>(items: readonly T[], date: ServiceDate): { parts: { item: T; weight: number }[]; away: number } | null {
  const closest = nearestTo(items, date);
  if (!closest) return null;
  const after = items.findIndex((i) => i.date >= date);
  if (after > 0 && items[after]!.date !== date) {
    const [a, b, day] = [items[after - 1]!, items[after]!, dayNumber(date)];
    const [toA, toB] = [day - dayNumber(a.date), dayNumber(b.date) - day];
    if (Math.min(toA, toB) <= closest.away) {
      return { parts: [{ item: a, weight: toB / (toA + toB) }, { item: b, weight: toA / (toA + toB) }], away: Math.min(toA, toB) };
    }
  }
  return { parts: [{ item: closest.item, weight: 1 }], away: closest.away };
}
