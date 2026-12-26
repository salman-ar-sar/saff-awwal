import type { CalcSettings } from '../types';

export type MethodId =
  | 'muslim_world_league' | 'egyptian' | 'karachi' | 'umm_al_qura' | 'dubai' | 'qatar' | 'kuwait'
  | 'moonsighting_committee' | 'singapore' | 'turkey' | 'tehran' | 'north_america' | 'custom';

export interface Method {
  id: MethodId;
  adhanName: string; // adhan's own name for it; MoonsightingCommittee switches on special seasonal rules
  /** Starting angles. The ones in CalcSettings are what is actually used. */
  fajrAngle: number;
  isha: CalcSettings['isha'];
  maghribAngle?: number; // Tehran only: Maghrib is later than sunset
  /** Whole minutes the method itself adds. Part of the method's definition, not a user correction. */
  minutes: Partial<Record<'sunrise' | 'dhuhr' | 'asr' | 'maghrib', number>>;
}

const angle = (a: number): CalcSettings['isha'] => ({ mode: 'angle', angle: a });
const after = (minutes: number): CalcSettings['isha'] => ({ mode: 'interval', minutes });

/** The methods in adhan 4.4.6, with its published angles and minutes (a test keeps the two in step). */
export const METHODS: readonly Method[] = [
  { id: 'muslim_world_league', adhanName: 'MuslimWorldLeague', fajrAngle: 18, isha: angle(17), minutes: { dhuhr: 1 } },
  { id: 'egyptian', adhanName: 'Egyptian', fajrAngle: 19.5, isha: angle(17.5), minutes: { dhuhr: 1 } },
  { id: 'karachi', adhanName: 'Karachi', fajrAngle: 18, isha: angle(18), minutes: { dhuhr: 1 } },
  { id: 'umm_al_qura', adhanName: 'UmmAlQura', fajrAngle: 18.5, isha: after(90), minutes: {} },
  { id: 'dubai', adhanName: 'Dubai', fajrAngle: 18.2, isha: angle(18.2), minutes: { sunrise: -3, dhuhr: 3, asr: 3, maghrib: 3 } },
  { id: 'qatar', adhanName: 'Qatar', fajrAngle: 18, isha: after(90), minutes: {} },
  { id: 'kuwait', adhanName: 'Kuwait', fajrAngle: 18, isha: angle(17.5), minutes: {} },
  { id: 'moonsighting_committee', adhanName: 'MoonsightingCommittee', fajrAngle: 18, isha: angle(18), minutes: { dhuhr: 5, maghrib: 3 } },
  { id: 'singapore', adhanName: 'Singapore', fajrAngle: 20, isha: angle(18), minutes: { dhuhr: 1 } },
  { id: 'turkey', adhanName: 'Turkey', fajrAngle: 18, isha: angle(17), minutes: { sunrise: -7, dhuhr: 5, asr: 4, maghrib: 7 } },
  { id: 'tehran', adhanName: 'Tehran', fajrAngle: 17.7, isha: angle(14), maghribAngle: 4.5, minutes: {} },
  { id: 'north_america', adhanName: 'NorthAmerica', fajrAngle: 15, isha: angle(15), minutes: { dhuhr: 1 } },
  { id: 'custom', adhanName: 'Other', fajrAngle: 18, isha: angle(18), minutes: {} },
];

export function methodById(id: string): Method {
  const m = METHODS.find((x) => x.id === id);
  if (!m) throw new RangeError(`Unknown calculation method: ${id}`);
  return m;
}

/** A method's angles plus the choices no method makes for you, which the caller must state. */
export function settingsFor(id: MethodId, rest: Pick<CalcSettings, 'asr' | 'highLatitude' | 'polar'>): CalcSettings {
  const { fajrAngle, isha } = methodById(id);
  return { method: id, fajrAngle, isha, ...rest };
}

const BY_COUNTRY: Readonly<Record<string, MethodId>> = {
  SA: 'umm_al_qura', AE: 'dubai', QA: 'qatar', KW: 'kuwait', EG: 'egyptian', TR: 'turkey', IR: 'tehran',
  PK: 'karachi', IN: 'karachi', BD: 'karachi', AF: 'karachi',
  SG: 'singapore', ID: 'singapore', US: 'north_america', CA: 'north_america',
};

/**
 * Only a starting point to offer the user, never a ruling on what a country or masjid follows.
 * `basis` is 'general' when nothing is known about the country, so the UI can say so.
 */
export function suggestMethod(countryCode: string | null): { suggestion: MethodId; basis: 'country' | 'general' } {
  const known = countryCode ? BY_COUNTRY[countryCode.trim().toUpperCase()] : undefined;
  return known ? { suggestion: known, basis: 'country' } : { suggestion: 'muslim_world_league', basis: 'general' };
}
