import type { ServiceDate } from '@/core/types';
import { zone } from '@/core/zone';

/** A date from a link. Anything unrecognised is ignored rather than guessed at. */
export function readDate(date?: string): ServiceDate | undefined {
  try {
    return date && zone.addDays(date, 0);
  } catch {
    return undefined;
  }
}
