import type { AdhanEvent, OverrideField, WallMinutes } from '../types';
import { localDigits, type Digits, type Lang } from '../zone/display';
import { usualPeriod } from './typing';

export { likelyPeriod, MAX_DIGITS, readTyped, typedText, usualPeriod, type Typed } from './typing';

const DAY = 1440;
const NOON = 720;
const two = (n: number) => String(n).padStart(2, '0');

export type Clock = '12h' | '24h';
export interface TimeFormat { lang: Lang; clock: Clock; digits?: Digits }
export interface TimeParts {
  time: string; // "12:10"
  period: string | null; // "AM", "م"; null on a 24-hour clock
  dayOffset: number; // 1 when the time falls on the next date
}

function assertWall(at: WallMinutes): void {
  if (!Number.isInteger(at) || at < -DAY || at >= 2 * DAY) throw new RangeError(`Not wall minutes: ${at}`);
}

export function timeParts(at: WallMinutes, { lang, clock, digits }: TimeFormat): TimeParts {
  assertWall(at);
  const dayOffset = Math.floor(at / DAY);
  const p = toPicker(at, clock);
  const hour = clock === '24h' ? two(p.hour) : String(p.hour);
  const names = lang === 'ar' ? { am: 'ص', pm: 'م' } : { am: 'AM', pm: 'PM' };
  return { time: localDigits(`${hour}:${two(p.minute)}`, digits), period: p.period && names[p.period], dayOffset };
}

/** "5:07 AM", "17:07", "12:10 AM (next day)", "12:10 ص (اليوم التالي)". */
export function formatTime(at: WallMinutes, format: TimeFormat): string {
  const { time, period, dayOffset } = timeParts(at, format);
  const ar = format.lang === 'ar';
  const day = dayOffset === 0 ? '' : dayOffset > 0
    ? (ar ? ' (اليوم التالي)' : ' (next day)')
    : (ar ? ' (اليوم السابق)' : ' (previous day)');
  return `${time}${period ? ` ${period}` : ''}${day}`;
}

// ---- Picker ----

/** 12-hour pickers use hour 1-12 with a period; 24-hour pickers use hour 0-23 and a null period. */
export interface PickerTime { hour: number; minute: number; period: 'am' | 'pm' | null }

/** What the picker shows. The date is not part of it: see resolvePicked for the way back. */
export function toPicker(at: WallMinutes, clock: Clock): PickerTime {
  assertWall(at);
  const m = ((at % DAY) + DAY) % DAY;
  const hour = Math.floor(m / 60);
  if (clock === '24h') return { hour, minute: m % 60, period: null };
  return { hour: hour % 12 || 12, minute: m % 60, period: hour < 12 ? 'am' : 'pm' };
}

/** As a board writes it: the period only when it is not the usual one, such as Isha after midnight. Speak it in full. */
export function boardParts(field: OverrideField, at: WallMinutes, format: TimeFormat): TimeParts {
  const parts = timeParts(at, format);
  return toPicker(at, format.clock).period === usualPeriod(field) ? { ...parts, period: null } : parts;
}

/** Clock minutes 0-1439. Throws on an impossible picker value. */
export function fromPicker({ hour, minute, period }: PickerTime): number {
  if (period !== null && period !== 'am' && period !== 'pm') throw new RangeError(`Not a clock period: ${String(period)}`);
  const [low, high] = period === null ? [0, 23] : [1, 12];
  if (!Number.isInteger(hour) || hour < low || hour > high || !Number.isInteger(minute) || minute < 0 || minute > 59) {
    throw new RangeError(`Not a clock time: ${hour}:${minute} ${period ?? ''}`);
  }
  return (period === null ? hour : (hour % 12) + (period === 'pm' ? 12 : 0)) * 60 + minute;
}

/** What is known about the day so far. Leave out anything the user has not entered. */
export interface PickContext {
  adhan: Partial<Record<AdhanEvent, WallMinutes | null>>;
  /** Next date's Fajr + 1440, only if the user saved it. Never a calculated one: this can rule a time out. */
  nextFajr?: WallMinutes | null;
}
export type Picked =
  | { kind: 'resolved'; at: WallMinutes }
  /**
   * Ask the user which one. `needs` is the time that would settle it, if entering it could. `evening` is the same
   * clock time as PM, given when the same-day reading cannot be right but this one can: AM was probably a slip.
   */
  | { kind: 'ambiguous'; options: [sameDay: WallMinutes, nextDay: WallMinutes]; needs: AdhanEvent | null; evening?: WallMinutes }
  /** Neither reading fits the times already entered. `at` is the same-day reading, for the validator to reject. */
  | { kind: 'conflict'; at: WallMinutes };

const ORDER: readonly AdhanEvent[] = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'];
const LONGEST_USUAL_GAP = 90; // the validator's own limit

/**
 * A time after midnight is taken as real only this many minutes after the prayer before it (Maghrib for Isha, Asr
 * for Maghrib). PM typed as AM always lands 12 hours or more after it, so the limit has to sit between the longest
 * real gap and 720. Longest real gaps, by calculation with an 18 degree Isha:
 *   Maghrib to Isha: 3h06 below 48N (Kerala about 1h15, Ramadan intervals 2h), 4h27 to 60N, 5h21 to 68N.
 *   Asr to Maghrib: 6h30 near the Arctic Circle in June, where Maghrib itself can pass midnight.
 */
export const LONGEST_NIGHT_GAP = { maghrib: 420, isha: 360 } as const;

/**
 * This day's Fajr + 1440 only guesses at the next one. A clock change can move it 60 minutes, and in the far north
 * it moves by up to 44 minutes from one day to the next.
 */
const NEXT_FAJR_SLACK = 105;

/** Only these can fall after midnight. Maghrib does in Reykjavik in June. */
const NIGHT_FIELDS: Partial<Record<OverrideField, { event: 'maghrib' | 'isha'; iqama: boolean }>> = {
  maghrib: { event: 'maghrib', iqama: false }, maghribIqama: { event: 'maghrib', iqama: true },
  isha: { event: 'isha', iqama: false }, ishaIqama: { event: 'isha', iqama: true },
  taraweeh: { event: 'isha', iqama: true },
};

/** Turns a picked clock time (0-1439) into wall minutes of the service date, or says why it cannot. */
export function resolvePicked(field: OverrideField, clock: number, ctx: PickContext): Picked {
  if (!Number.isInteger(clock) || clock < 0 || clock >= DAY) throw new RangeError(`Not a clock time: ${clock}`);
  const night = NIGHT_FIELDS[field];
  if (!night) return { kind: 'resolved', at: clock };

  const { adhan } = ctx;
  const ownAdhan = night.iqama ? adhan[night.event] ?? null : null;
  const earlier = ORDER.slice(0, ORDER.indexOf(night.event)).map((e) => adhan[e]).filter((v) => v != null);
  const after = (at: number) => earlier.every((v) => at > v) && (ownAdhan === null || at >= ownAdhan);
  const nextDay = clock + DAY;
  const sameFits = after(clock);
  const saved = ctx.nextFajr ?? null;
  const latestFajr = saved ?? (adhan.fajr != null ? adhan.fajr + DAY + NEXT_FAJR_SLACK : null);
  // A next-day reading cannot be later than the next Fajr, so it can never be an afternoon or evening time.
  // They may be equal: far north in summer both can fall at the middle of the night.
  const nextPossible = clock < NOON && after(nextDay) && (latestFajr === null || nextDay <= latestFajr);
  if (!nextPossible) return { kind: sameFits ? 'resolved' : 'conflict', at: clock };

  const before = Math.max(...earlier, ownAdhan ?? -Infinity); // the latest time known to come first
  const soon = nextDay - before <= LONGEST_NIGHT_GAP[night.event];
  const nextCertain = (latestFajr !== null && soon) || (ownAdhan !== null && nextDay - ownAdhan <= LONGEST_USUAL_GAP);
  if (!sameFits && nextCertain) return { kind: 'resolved', at: nextDay };
  return {
    kind: 'ambiguous',
    options: [clock, nextDay],
    needs: latestFajr === null ? 'fajr' : adhan.maghrib == null && night.event === 'isha' ? 'maghrib' : null,
    ...(!sameFits && after(clock + NOON) && { evening: clock + NOON }),
  };
}
