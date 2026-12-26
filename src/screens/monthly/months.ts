import { calculate } from '@/core/calc';
import { blocksOf, monthsBySun, type BlockMonths, type MonthBlock, type PageText, type SunAt } from '@/core/monthly';
import type { ServiceDate } from '@/core/types';
import type { MasjidTimes } from '@/services/resolved-days';

/** Months to choose from: a little back, and a year ahead. */
const [BACK, AHEAD] = [2, 12];
export const monthAfter = (month: string, by: number) => {
  const [year, m] = month.split('-').map(Number) as [number, number];
  const n = year * 12 + m - 1 + by;
  return `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, '0')}`;
};
export const monthsAround = (today: ServiceDate) => Array.from({ length: BACK + AHEAD + 1 }, (_, i) => monthAfter(today.slice(0, 7), i - BACK));

function sunOf({ facts, fit }: MasjidTimes): SunAt | null {
  const { lat, lon, timezone: tz } = facts;
  if (lat === null || lon === null) return null;
  const known = new Map<ServiceDate, ReturnType<typeof calculate>['wall']>();
  return (date, event) => {
    let day = known.get(date);
    if (!day) known.set(date, (day = calculate({ date, lat, lon, tz, settings: fit.settings }).wall));
    return day[event];
  };
}

export interface MonthGuess {
  /** Empty when the photos show one month. */
  blocks: MonthBlock[];
  /** For each block in order, or for the one month. Null when nothing says which. */
  months: string[] | null;
  /** From the sun, and not from a name on the page. */
  bySun: boolean;
}

/** `named`: the months the page names, the likeliest first. */
export function guessMonths(pages: readonly PageText[], named: readonly { month: string; confidence: number }[], times: MasjidTimes, today: ServiceDate): MonthGuess {
  const blocks = blocksOf(pages);
  if (blocks.length === 0 && named[0]) {
    // Two months that fit equally well are not a guess.
    return { blocks, months: named[0].confidence > (named[1]?.confidence ?? 0) ? [named[0].month] : null, bySun: false };
  }
  // Months that all have their name on the page, one after another, in the only way that is possible.
  const names = new Set(named.map((n) => n.month));
  const runs = [...names].map((first) => blocks.map((_, i) => monthAfter(first, i))).filter((run) => run.every((m) => names.has(m)));
  if (blocks.length > 0 && runs.length === 1) return { blocks, months: runs[0]!, bySun: false };
  const sun = sunOf(times);
  const months = sun && monthsBySun(pages, sun, monthsAround(today));
  return { blocks, months, bySun: months !== null };
}

/** One block's month, and whether its days are wanted. */
export interface BlockChoice { month: string | null; wanted: boolean }

/** Printed months follow each other, so the first one chosen gives the rest. After that each is changed alone. */
export function chooseMonth(all: readonly BlockChoice[], at: number, month: string, today: ServiceDate): BlockChoice[] {
  const first = all.every((c) => c.month === null);
  return all.map((c, i) => {
    if (i !== at && !first) return c;
    const own = monthAfter(month, i - at);
    return { month: own, wanted: first ? own >= today.slice(0, 7) || i === at : true };
  });
}

/** What the draft keeps: a month for each block, or null for one that is left out. */
export const monthsOf = (blocks: readonly MonthBlock[], all: readonly BlockChoice[]): BlockMonths =>
  Object.fromEntries(blocks.map((b, i) => [b.key, all[i]!.wanted ? all[i]!.month : null]));
