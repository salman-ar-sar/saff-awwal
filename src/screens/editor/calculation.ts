import { calculate, settingsFor, suggestMethod, type MethodId } from '@/core/calc';
import type { AdhanEvent, CalcSettings, ConfirmedDay, ServiceDate, UserCalcChoices, ValidationInput } from '@/core/types';
import type { DayDraft } from '@/data/contract';

import { ADHANS } from './draft';

/** What the user picked on the "Calculated times" screen. Both are theirs to choose, so neither has a default. */
export interface CalculatedStart { method: MethodId; asr: CalcSettings['asr'] }

// Where the sun gives no answer the field stays empty for the user; it is not filled by a rule they never saw.
const REST = { highLatitude: 'middle_of_night', polar: 'unresolved' } as const;

/** No location means no calculated times. */
interface Place { latitude: number | null; longitude: number | null; timezone: string }

interface Calculated {
  times: Partial<Record<AdhanEvent, number>>;
  /** Left out because the sun does not get low enough that night. */
  sunTooHigh: AdhanEvent[];
}

function adhansOn({ latitude, longitude, timezone }: Place, date: ServiceDate, settings: CalcSettings): Calculated {
  const none: Calculated = { times: {}, sunTooHigh: [] };
  if (latitude === null || longitude === null) return none;
  try {
    const { wall, sunTooHigh } = calculate({ date, lat: latitude, lon: longitude, tz: timezone, settings });
    const times: Calculated['times'] = {};
    for (const e of ADHANS) {
      const at = wall[e];
      // Far north, Fajr can fall before midnight. The day cannot hold that, so it is left for the user.
      if (at !== null && at >= 0 && !sunTooHigh.includes(e)) times[e] = at;
    }
    return { times, sunTooHigh };
  } catch {
    return none; // no calculation is shown as no times, never as a guess
  }
}

export function calculatedDraft(place: Place, date: ServiceDate, start: CalculatedStart): { draft: DayDraft; sunTooHigh: AdhanEvent[] } {
  const { times, sunTooHigh } = adhansOn(place, date, settingsFor(start.method, { asr: start.asr, ...REST }));
  return { draft: { date, times, estimatedAdhans: ADHANS.filter((e) => times[e] !== undefined) }, sunTooHigh };
}

/**
 * For the validator only, which compares each day's difference from calculation. Never shown.
 * Standard and Hanafi Asr drift apart by season, so unless the user chose a rule this uses the one that fits the
 * nearest confirmed day better.
 */
export function calculatedForChecks(
  place: Place, date: ServiceDate, nearest: ConfirmedDay | null, choices: UserCalcChoices,
): ValidationInput['calculated'] {
  const base = settingsFor(suggestMethod(null).suggestion, { asr: 'standard', ...REST });
  const on = (day: ServiceDate, asr: CalcSettings['asr']) => ({ adhan: adhansOn(place, day, { ...base, asr, ...choices }).times });
  if (!nearest) return { draftDate: on(date, 'standard'), nearestDate: null };
  const [standard, hanafi] = [on(nearest.date, 'standard'), on(nearest.date, 'hanafi')];
  const miss = (c: typeof standard) => Math.abs((c.adhan.asr ?? Infinity) - nearest.adhan.asr);
  const fits = !nearest.estimatedAdhans.includes('asr') && miss(hanafi) < miss(standard) ? 'hanafi' : 'standard';
  return { draftDate: on(date, fits), nearestDate: fits === 'hanafi' ? hanafi : standard };
}
