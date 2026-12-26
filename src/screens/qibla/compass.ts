import { normalizeDegrees } from '@/core/qibla';

/** The nearest of eight: 0 is north, 2 is east. */
export const compassPoint = (degrees: number) => (Math.round(normalizeDegrees(degrees) / 45) % 8) as 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;

/** Places in the dial's front row. Odd, because it fills from the middle like the one on Today. */
export const ROW = 9;
/** More of the row is lit the nearer the phone points to the Qibla. All of it means facing. */
export function litInRow(need: number, facing: boolean): number {
  if (facing) return ROW;
  const away = Math.abs(need);
  return away <= 22 ? 7 : away <= 45 ? 5 : away <= 90 ? 3 : 1;
}

const FACING = 3;
/** Slightly wider on the way out, so a hand that is not quite still does not make it flicker. */
export const isFacing = (need: number, before: boolean) => Math.abs(need) <= (before ? FACING + 1 : FACING);

/**
 * The compass heading of the top of the phone, from Reanimated's rotation sensor, whose yaw is in radians and grows
 * anticlockwise. On iOS yaw 0 has the phone's right side to magnetic north, so its top points west; on Android it has
 * the top to north. `turned` is how far the screen itself has turned with the phone.
 */
export function headingFromYaw(yaw: number, turned: number, ios: boolean): number {
  'worklet';
  const top = (ios ? 270 : 0) - (yaw * 180) / Math.PI + turned;
  return ((top % 360) + 360) % 360;
}
