import type { OverrideField } from '../types';
import type { Clock } from './index';

/** Digits push in from the right, as they are read off a board: "616" is 6:16 and "1249" is 12:49. */
export const MAX_DIGITS = 4;

export type Typed =
  | { kind: 'empty' }
  | { kind: 'partial' } // not a time yet, but another digit could make it one
  | { kind: 'impossible' } // no further digit can: 6:65, or 15:45 on a 12-hour clock
  | { kind: 'time'; hour: number; minute: number };

function complete(digits: string, clock: Clock) {
  if (digits.length < 3) return null;
  const hour = Number(digits.slice(0, -2));
  const minute = Number(digits.slice(-2));
  const hourFits = clock === '24h' ? hour <= 23 : hour >= 1 && hour <= 12;
  return hourFits && minute <= 59 ? { hour, minute } : null;
}

const canBecome = (digits: string, clock: Clock): boolean =>
  complete(digits, clock) !== null || (digits.length < MAX_DIGITS && [...'0123456789'].some((d) => canBecome(digits + d, clock)));

export function readTyped(digits: string, clock: Clock): Typed {
  if (digits === '') return { kind: 'empty' };
  const time = complete(digits, clock);
  if (time) return { kind: 'time', ...time };
  return { kind: canBecome(digits, clock) ? 'partial' : 'impossible' };
}

/** What the pad shows. Dashes stand for what is still missing, so a half-typed time never looks like a whole one. */
export function typedText(digits: string): string {
  const at = (fromEnd: number) => digits.at(-fromEnd) ?? '–';
  return `${digits.length === MAX_DIGITS ? digits[0] : ''}${at(3)}:${at(2)}${at(1)}`;
}

/** The half of the day a time usually falls in, as boards take for granted. For deciding whether to write it. */
export function usualPeriod(field: OverrideField): 'am' | 'pm' {
  return field === 'fajr' || field === 'fajrIqama' || field === 'sunrise' ? 'am' : 'pm';
}

/**
 * Which of AM and PM the number pad starts on. It is shown, can be changed, and only ever saves a tap:
 * resolvePicked still decides which night the time belongs to. From docs/design-review/DIRECTION.md, point 5.
 */
export function likelyPeriod(field: OverrideField, hour: number | null): 'am' | 'pm' {
  const near = (...hours: number[]) => hour !== null && hours.includes(hour);
  switch (field) {
    case 'dhuhr': case 'dhuhrIqama': case 'khutbah': case 'jumuahSalah':
      return near(10, 11) ? 'am' : 'pm';
    // The design's table has AM at 1, 2 and 3 here too, but London's Maghrib is at 3:51 PM in December, Shetland's
    // before 3. Only just after midnight, as in Reykjavik in June, is AM the likelier one.
    case 'maghrib': case 'maghribIqama':
      return near(12) ? 'am' : 'pm';
    case 'isha': case 'ishaIqama': case 'taraweeh':
      return near(12, 1, 2, 3) ? 'am' : 'pm';
    default:
      return usualPeriod(field);
  }
}
