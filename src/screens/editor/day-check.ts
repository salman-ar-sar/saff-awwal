import type { ConfirmedDay, Issue, ServiceDate, UserCalcChoices } from '@/core/types';
import { dayLater, validator } from '@/core/validate';
import type { DayDraft, Masjid } from '@/data/contract';

import { calculatedForChecks } from './calculation';
import { partialTimes } from './draft';

/** What a day is checked against. */
export interface CheckData { masjid: Masjid; nearest: ConfirmedDay | null; nextDay: ConfirmedDay | null; choices: UserCalcChoices }

/** Only a Fajr someone confirmed. A calculated one, saved as an estimate or not, must never rule out a typed time. */
export const confirmedNextFajr = ({ nextDay }: Pick<CheckData, 'nextDay'>) =>
  nextDay && !nextDay.estimatedAdhans.includes('fajr') ? nextDay.adhan.fajr + 1440 : null;

/** The one check a whole day passes before it is saved, whether it was typed, scanned or confirmed. */
export function dayCheck(data: CheckData, date: ServiceDate): (draft: DayDraft) => Issue[] {
  const { masjid, nearest, choices } = data;
  const tz = masjid.timezone;
  const calculated = calculatedForChecks(masjid, date, nearest, choices);
  const nextFajr = confirmedNextFajr(data);
  return (draft) =>
    validator.check({
      date, tz, draft: partialTimes(draft), nearest, calculated,
      nextFajr: nextFajr ?? (draft.times.fajr === undefined ? null : dayLater(date, tz, draft.times.fajr)),
    });
}
