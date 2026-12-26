// Compass headings are angles: 359 and 1 are two degrees apart.
import { normalizeDegrees } from './bearing';

/** The shortest turn from one heading to another, over -180 up to 180. Positive is clockwise. */
export const signedTurn = (from: number, to: number): number => normalizeDegrees(to - from + 180) - 180;

export const aligned = (heading: number, bearing: number, tolerance = 3): boolean =>
  Math.abs(signedTurn(heading, bearing)) <= tolerance;

/** Low-pass filter. `weight` is how much of the new reading is taken, above 0 and at most 1. */
export function smoothHeading(previous: number | null, next: number, weight = 0.2): number {
  if (previous === null) return normalizeDegrees(next);
  return normalizeDegrees(previous + weight * signedTurn(previous, next));
}
