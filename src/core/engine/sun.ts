import { calculateInstants, settingsFor, toMinute, type MethodId } from '../calc';
import { toHijri } from '../hijri';
import type { AdhanEvent, CalcSettings, ConfirmedDay, EpochMs, Follows, MasjidFacts, Prayer, ServiceDate, WallMinutes } from '../types';
import { offsetMinutes, zone } from '../zone';

export const EVENTS: readonly AdhanEvent[] = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'];
export const MINUTE = 60_000;
const DAY = 86_400_000;
const RAMADAN = 9;
const RAMADAN_ISHA_EXTRA = 30 * MINUTE;

export type Instants = Record<AdhanEvent, EpochMs | null>;
export interface Place { lat: number; lon: number }

/** Null unless both coordinates are there: half a location is none. */
export const placeOf = ({ lat, lon }: MasjidFacts): Place | null => (lat === null || lon === null ? null : { lat, lon });

const dayNumbers = new Map<ServiceDate, number>();
/** Whole days since 1970, for counting between dates. Remembered: one resolved day asks for every saved date many times. */
export function dayNumber(date: ServiceDate): number {
  let n = dayNumbers.get(date);
  if (n === undefined) dayNumbers.set(date, (n = Date.parse(date) / DAY));
  return n;
}

export const inRamadan = (m: MasjidFacts, date: ServiceDate): boolean => toHijri(date, m.hijri.offset)?.month === RAMADAN;

/**
 * Whether Umm al-Qura's Ramadan Isha (30 minutes later) applies to this masjid: its own choice, or on in Saudi
 * Arabia only. It has an effect only while the method in use is Umm al-Qura.
 */
export function ramadanIshaOn({ choices, country }: Pick<MasjidFacts, 'choices' | 'country'>): boolean {
  return choices.ramadanIsha ?? country?.trim().toUpperCase() === 'SA';
}

export const ramadanIshaExtra = (m: MasjidFacts, method: string, date: ServiceDate): number =>
  method === 'umm_al_qura' && ramadanIshaOn(m) && inRamadan(m, date) ? RAMADAN_ISHA_EXTRA : 0;

/** What the method gives for a date, including the parts of a method that depend on the calendar or on rounding. */
export function sunTimes(m: MasjidFacts, place: Place, settings: CalcSettings, date: ServiceDate): Instants {
  const out = calculateInstants({ date, ...place, tz: m.timezone, settings });
  if (out.isha !== null) out.isha += ramadanIshaExtra(m, settings.method, date);
  // Rounded before any offset is taken, so a published time and its calculation agree exactly.
  if (settings.method === 'singapore') for (const e of EVENTS) if (out[e] !== null) out[e] = toMinute(date, out[e], m.timezone, settings.method).instant;
  return out;
}

/** The settings of a method the masjid is known to follow. */
export const followed = ({ choices }: Pick<MasjidFacts, 'choices'>, { method, asr }: Pick<Follows, 'method' | 'asr'>): CalcSettings =>
  settingsFor(method as MethodId, { asr, highLatitude: choices.highLatitude ?? 'middle_of_night', polar: choices.polar ?? 'unresolved' });

/** Whether the masjid's answer is known for nights when the sun does not get low enough. Moonsighting has its own. */
export const nightRuleKnown = ({ choices }: Pick<MasjidFacts, 'choices'>, method: string | undefined): boolean =>
  !!choices.highLatitude || method === 'moonsighting_committee';

/** The saved Adhans as instants, leaving out the ones the app filled in itself. */
export function savedInstants(day: ConfirmedDay, tz: string): Instants {
  // Asking for the offset is slow on a phone. Where it is the same on both sides of the day, once is enough.
  const midnight = Date.parse(day.date);
  const [before, after] = [offsetMinutes(midnight - DAY, tz), offsetMinutes(midnight + 3 * DAY, tz)];
  const instant = (at: WallMinutes) => (before === after ? midnight + (at - before) * MINUTE : zone.toInstant(day.date, at, tz));
  const out = {} as Instants;
  for (const e of EVENTS) out[e] = day.estimatedAdhans.includes(e) ? null : instant(day.adhan[e]);
  return out;
}

/** A day without the times that were confirmed from an estimate. An Adhan has to stay, so it is marked as the app's own. */
function ownTimes(day: ConfirmedDay): ConfirmedDay {
  const { fromEstimate, ...own } = day;
  if (!fromEstimate?.length) return day;
  own.iqama = { ...own.iqama };
  for (const field of fromEstimate) {
    if (field === 'khutbah' || field === 'jumuahSalah') delete own[field];
    else if (field.endsWith('Iqama')) delete own.iqama[field.slice(0, -5) as Prayer];
    else own.estimatedAdhans = [...own.estimatedAdhans.filter((e) => e !== field), field as AdhanEvent];
  }
  return own;
}

/** Days the app may learn from. A confirmed estimate is the app's own guess. */
export const learnable = (m: MasjidFacts): ConfirmedDay[] =>
  m.history.filter((d) => d.source !== 'estimate_confirmed').map(ownTimes).sort((a, b) => (a.date < b.date ? -1 : 1));
