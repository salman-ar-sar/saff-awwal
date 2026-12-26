import type { ServiceDate, UserCalcChoices } from '@/core/types';
import type { DayDraft, Masjid, StoredDay } from '@/data/contract';
import { dayCheck } from '@/screens/editor/day-check';
import { draftFromDay, PRAYERS, toSaveDay } from '@/screens/editor/draft';
import type { MasjidTimes } from '@/services/resolved-days';

import type { Filled } from './gaps';

type Time = keyof DayDraft['times'];
export interface Missing extends Filled { saved: StoredDay }

/** Saved days from `today` on that have no Iqama where the app can work one out. Never after an Adhan that is itself a guess. */
export function savedWithoutIqama(history: readonly StoredDay[], times: MasjidTimes, today: ServiceDate): Missing[] {
  return history.filter((d) => d.date >= today).flatMap((saved): Missing[] => {
    const has = draftFromDay(saved).times;
    if (has.khutbah !== undefined && PRAYERS.every((p) => has[`${p}Iqama`] !== undefined)) return [];
    const adhan = Object.fromEntries(Object.entries(saved.adhan).filter(([event]) => !(saved.estimatedAdhans as string[]).includes(event)));
    const found = Object.entries(times.iqamasFor(saved.date, adhan)).filter(([field]) => has[field as Time] === undefined);
    return found.length > 0 ? [{ saved, date: saved.date, adhan, times: Object.fromEntries(found) }] : [];
  }).sort((a, b) => (a.date < b.date ? -1 : 1));
}

/** Each day with its Iqamas added and marked, except those where they would raise a problem that nobody has looked at. */
export function fillSaved(missing: readonly Missing[], history: readonly StoredDay[], masjid: Masjid, choices: UserCalcChoices) {
  const byDate = [...history].sort((a, b) => (a.date < b.date ? -1 : 1));
  const ready: Missing[] = [], look: Missing[] = [];
  const days = missing.flatMap((day) => {
    const { saved, date, times } = day;
    const n = byDate.findIndex((d) => d.date === date);
    const next = byDate[n + 1] ?? null;
    const issues = dayCheck({ masjid, choices, nearest: byDate[n - 1] ?? next, nextDay: next }, date);
    const own = draftFromDay(saved);
    const draft: DayDraft = {
      ...own,
      times: { ...own.times, ...Object.fromEntries(Object.entries(times).map(([field, time]) => [field, time.at])) },
      fromEstimate: [...(own.fromEstimate ?? []), ...(Object.keys(times) as Time[])],
    };
    const before = new Set(issues(own).map((i) => i.code + i.field));
    const filled = issues(draft).some((i) => !before.has(i.code + i.field)) ? null : toSaveDay(draft, saved.source, saved.acceptedWarnings);
    (filled ? ready : look).push(day);
    return filled ? [{ ...filled, keepPhoto: true as const }] : [];
  });
  return { days, ready, look };
}
