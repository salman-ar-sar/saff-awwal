// Allowed values, shared by the store's writers and the backup reader.
import { METHODS } from '@/core/calc/methods';
import type { AlertKind, Follows, IqamaTarget, OverrideField, Prayer, UserCalcChoices } from '@/core/types';

export const PRAYERS: readonly Prayer[] = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
export const EVENTS = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'] as const;
export const IQAMA_TARGETS: readonly IqamaTarget[] = [...PRAYERS, 'khutbah', 'jumuahSalah'];
export const OVERRIDE_FIELDS: readonly OverrideField[] = [
  ...EVENTS, ...PRAYERS.map((p) => `${p}Iqama` as const), 'khutbah', 'jumuahSalah', 'taraweeh',
];
export const ALERT_KINDS: readonly AlertKind[] = [
  ...PRAYERS.flatMap((p) => [`${p}.adhan`, `${p}.iqama`] as const), 'suhoor', 'iftar', 'taraweeh',
];
export const LAST_MINUTE = 2159; // noon on the next date, the database's own limit

export const isInt = (v: unknown, min: number, max: number): v is number =>
  Number.isInteger(v) && (v as number) >= min && (v as number) <= max;

/** The same limits as core/calc, which throws outside them. A test keeps the two in step. */
const isAngle = (v: unknown) => typeof v === 'number' && v >= 1 && v <= 30;
const among = (values: readonly string[]) => (v: unknown) => typeof v === 'string' && values.includes(v);

export const CHOICE_CHECKS: Record<keyof UserCalcChoices, (v: unknown) => boolean> = {
  method: among(METHODS.map((m) => m.id)),
  fajrAngle: isAngle,
  isha: (v) => {
    const isha = v as { mode?: unknown; angle?: unknown; minutes?: unknown } | null;
    if (typeof isha !== 'object' || isha === null || Object.keys(isha).length !== 2) return false;
    return isha.mode === 'angle' ? isAngle(isha.angle) : isha.mode === 'interval' && isInt(isha.minutes, 1, 300);
  },
  asr: among(['standard', 'hanafi']),
  highLatitude: among(['middle_of_night', 'seventh_of_night', 'twilight_angle']),
  polar: among(['aqrab_balad', 'aqrab_yaum', 'unresolved']),
  ramadanIsha: (v) => typeof v === 'boolean',
};

export function isFollows(v: unknown): v is Follows {
  const f = v as Partial<Record<keyof Follows, unknown>> | null;
  if (typeof f !== 'object' || f === null || Object.keys(f).length !== 3) return false;
  const minutes = f.minutes as Record<string, unknown> | null | undefined;
  return CHOICE_CHECKS.method(f.method) && f.method !== 'custom' && CHOICE_CHECKS.asr(f.asr)
    && typeof minutes === 'object' && minutes !== null && Object.keys(minutes).length === EVENTS.length
    && EVENTS.every((e) => isInt(minutes[e], -30, 30));
}
