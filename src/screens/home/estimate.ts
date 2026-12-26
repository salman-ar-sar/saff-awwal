import { timeOf, type DayField } from '@/core/next';
import type { AdhanEvent, Issue, ResolvedDay, ServiceDate } from '@/core/types';

const EVENTS: readonly AdhanEvent[] = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'];
const FIELDS: readonly DayField[] = [
  'fajr', 'fajrIqama', 'sunrise', 'dhuhr', 'dhuhrIqama', 'khutbah', 'jumuahSalah', 'asr', 'asrIqama', 'maghrib', 'maghribIqama', 'isha', 'ishaIqama',
];

/** Where the app's own times on a day came from. */
export interface EstimateSummary {
  /** Worked out from saved dates or a rule. */
  estimated: DayField[];
  /** The nearest saved date behind them. Null when only a rule is. */
  from: ServiceDate | null;
  low: boolean;
  /** From the masjid's place alone. */
  calculated: DayField[];
  /** This date's own Iqama, kept at its distance from an Adhan changed for the day. */
  moved: DayField[];
  /** Nothing on the day is the masjid's own. */
  whole: boolean;
}

export const daysApart = (a: ServiceDate, b: ServiceDate) => Math.abs(Date.parse(a) - Date.parse(b)) / 86_400_000;

export function estimateOf(day: ResolvedDay): EstimateSummary | null {
  const out: EstimateSummary = { estimated: [], from: null, low: false, calculated: [], moved: [], whole: true };
  for (const field of FIELDS) {
    const from = timeOf(day, field)?.from;
    if (!from) continue;
    if (from.kind === 'calculated') out.calculated.push(field);
    else if (from.kind !== 'estimate') out.whole = false;
    else if (from.from.length === 1 && from.from[0] === day.date) out.moved.push(field);
    else {
      out.estimated.push(field);
      out.low ||= from.low;
      for (const date of from.from) if (out.from === null || daysApart(date, day.date) < daysApart(out.from, day.date)) out.from = date;
    }
  }
  return out.estimated.length + out.calculated.length + out.moved.length > 0 ? out : null;
}

/** The app's own times on the day, other than an Iqama that only moved with an Adhan changed for the day. */
export function guessesOn(day: ResolvedDay): DayField[] {
  const summary = estimateOf(day);
  return summary ? [...summary.estimated, ...summary.calculated] : [];
}

/** Only a whole day the database can hold may be confirmed. Far north, a calculated Fajr can fall before midnight. */
export const canConfirm = (day: ResolvedDay): boolean =>
  EVENTS.every((e) => (day.adhan[e]?.at ?? -1) >= 0) && guessesOn(day).length > 0;

/** An Iqama left out because its usual time is before the Adhan, not one that is shown there. */
export const isLeftOut = (issue: Issue, day: ResolvedDay): boolean =>
  issue.code === 'iqama_before_adhan' && !timeOf(day, issue.field as DayField);

/** Adhans the sun gives no time for, and whether it is because it stays too high at night. */
export function missingAdhans(day: ResolvedDay): { events: AdhanEvent[]; sunTooHigh: boolean } {
  const events = EVENTS.filter((e) => day.adhan[e] === null);
  return { events, sunTooHigh: events.every((e) => e === 'fajr' || e === 'isha') };
}
