import type { AdhanEvent, DayField, IssueCode, Prayer, ServiceDate, TimetableSource, UserCalcChoices } from '@/core/types';

import type { AppSettings, LocationSource, Masjid, StoredDay } from './contract';
import type { SqlValue } from './driver';
import { CorruptDataError, InvalidInputError } from './errors';

const ADHAN: Record<AdhanEvent, true> = { fajr: true, sunrise: true, dhuhr: true, asr: true, maghrib: true, isha: true };
const FIELDS: Record<DayField, true> = {
  ...ADHAN, fajrIqama: true, dhuhrIqama: true, asrIqama: true, maghribIqama: true, ishaIqama: true, khutbah: true, jumuahSalah: true,
};
export const DAY_FIELDS = Object.keys(FIELDS) as DayField[];
const WARNINGS: Record<IssueCode, true> = {
  missing_adhan: true, out_of_order: true, iqama_before_adhan: true, salah_before_khutbah: true,
  gap_over_90: true, iqama_after_next_adhan: true, jump_over_15: true,
};
const EVENTS = Object.keys(ADHAN) as AdhanEvent[];
const PRAYERS: Prayer[] = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];

export interface MasjidRow {
  id: string; name: string; name_ar: string | null; city: string | null; country: string | null;
  timezone: string; latitude: number | null; longitude: number | null; location_source: LocationSource | null;
  notes: string | null; hijri_offset: number; hijri_advance_at_maghrib: number;
}
export interface SettingsRow {
  active_masjid_id: string | null; theme: AppSettings['theme'];
  time_format: AppSettings['timeFormat']; language: AppSettings['language'];
  home_view: AppSettings['homeView'];
  ramadan_preview: number;
}
export type DayRow = {
  id: string; service_date: string; source: TimetableSource; accepted_warnings: string | null;
  estimated_adhans: string; from_estimate: string; confirmed_at: number; photo: string | null;
} & Record<string, unknown>;
export interface CalcRow {
  user_method: string | null; user_fajr_angle: number | null; user_isha_mode: 'angle' | 'interval' | null;
  user_isha_angle: number | null; user_isha_interval: number | null; user_asr: UserCalcChoices['asr'] | null;
  user_high_lat: UserCalcChoices['highLatitude'] | null; user_polar: UserCalcChoices['polar'] | null;
  user_ramadan_isha: number | null;
  follows: string | null;
}

export const toMasjid = (r: MasjidRow): Masjid => ({
  id: r.id, name: r.name, nameAr: r.name_ar, city: r.city, country: r.country, timezone: r.timezone,
  latitude: r.latitude, longitude: r.longitude, locationSource: r.location_source, notes: r.notes,
  hijriOffset: r.hijri_offset, hijriAdvanceAtMaghrib: r.hijri_advance_at_maghrib === 1,
});

export const toSettings = (r: SettingsRow): AppSettings => ({
  activeMasjidId: r.active_masjid_id, theme: r.theme, timeFormat: r.time_format, language: r.language, homeView: r.home_view,
  ramadanPreview: r.ramadan_preview === 1,
});

export function toChoices(r: CalcRow): UserCalcChoices {
  const out: UserCalcChoices = {};
  if (r.user_method !== null) out.method = r.user_method;
  if (r.user_fajr_angle !== null) out.fajrAngle = r.user_fajr_angle;
  if (r.user_isha_mode === 'angle') out.isha = { mode: 'angle', angle: r.user_isha_angle! };
  if (r.user_isha_mode === 'interval') out.isha = { mode: 'interval', minutes: r.user_isha_interval! };
  if (r.user_asr != null) out.asr = r.user_asr;
  if (r.user_high_lat != null) out.highLatitude = r.user_high_lat;
  if (r.user_polar != null) out.polar = r.user_polar;
  if (r.user_ramadan_isha != null) out.ramadanIsha = r.user_ramadan_isha === 1;
  return out;
}

/** A time is a whole number of minutes. SQLite would keep 281.5 and turn NaN into NULL, so check here. */
function minutes(value: unknown, field: string): number | null {
  if (value === undefined || value === null) return null; // NOT NULL columns still reject this
  if (!Number.isInteger(value)) throw new InvalidInputError(`${field} must be whole minutes, got ${String(value)}`);
  return value as number;
}

/** Rejects dates like 2026-02-30. Wrongly shaped strings are left to the schema's own check. */
export function checkDate(date: ServiceDate): void {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) return;
  const d = new Date(0);
  d.setUTCFullYear(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  if (d.toISOString().slice(0, 10) !== date) throw new InvalidInputError(`Not a calendar date: ${date}`);
}

function listOf<T extends string>(value: unknown, known: Record<T, true>): value is T[] {
  return Array.isArray(value) && value.every((v) => typeof v === 'string' && Object.prototype.hasOwnProperty.call(known, v));
}

const DAY_TIME_COLUMNS = [
  ...EVENTS.map((e) => `${e}_min`),
  ...PRAYERS.map((p) => `${p}_iqama_min`),
  'khutbah_min',
  'jumuah_salah_min',
];

export interface DayInput {
  adhan: Record<AdhanEvent, number>;
  iqama: Partial<Record<Prayer, number>>;
  khutbah?: number; jumuahSalah?: number;
  estimatedAdhans: AdhanEvent[];
  fromEstimate?: DayField[];
  acceptedWarnings: IssueCode[];
}

/** What encodeDay gives a value for, in its order. */
export const DAY_VALUE_COLUMNS = [...DAY_TIME_COLUMNS, 'accepted_warnings', 'estimated_adhans', 'from_estimate'];
export function encodeDay(day: DayInput): SqlValue[] {
  if (!listOf(day.estimatedAdhans, ADHAN)) throw new InvalidInputError('estimatedAdhans must list adhan events');
  if (!listOf(day.acceptedWarnings, WARNINGS)) throw new InvalidInputError('acceptedWarnings must list issue codes');
  if (!listOf(day.fromEstimate ?? [], FIELDS)) throw new InvalidInputError('fromEstimate must list times of a day');
  return [
    ...EVENTS.map((e) => minutes(day.adhan[e], e)),
    ...PRAYERS.map((p) => minutes(day.iqama[p], `${p} iqama`)),
    minutes(day.khutbah, 'khutbah'),
    minutes(day.jumuahSalah, 'jumuahSalah'),
    JSON.stringify(day.acceptedWarnings),
    JSON.stringify(day.estimatedAdhans),
    JSON.stringify(day.fromEstimate ?? []),
  ];
}

export function toDay(r: DayRow): StoredDay {
  const corrupt = (field: string) => new CorruptDataError(`timetable_day ${r.id}: unreadable ${field}`);
  const time = (column: string): number | undefined => {
    const v = r[column];
    if (v === null) return undefined;
    if (!Number.isInteger(v)) throw corrupt(column);
    return v as number;
  };
  const list = <T extends string>(text: string, known: Record<T, true>, field: string): T[] => {
    let value: unknown;
    try {
      value = JSON.parse(text);
    } catch {
      throw corrupt(field);
    }
    if (!listOf(value, known)) throw corrupt(field);
    return value;
  };

  const adhan = {} as Record<AdhanEvent, number>;
  for (const e of EVENTS) {
    const v = time(`${e}_min`);
    if (v === undefined) throw corrupt(`${e}_min`);
    adhan[e] = v;
  }
  const iqama: Partial<Record<Prayer, number>> = {};
  for (const p of PRAYERS) {
    const v = time(`${p}_iqama_min`);
    if (v !== undefined) iqama[p] = v;
  }
  const day: StoredDay = {
    id: r.id,
    date: r.service_date,
    source: r.source,
    adhan,
    iqama,
    estimatedAdhans: list(r.estimated_adhans, ADHAN, 'estimated_adhans'),
    acceptedWarnings: r.accepted_warnings === null ? [] : list(r.accepted_warnings, WARNINGS, 'accepted_warnings'),
    confirmedAt: r.confirmed_at,
    photo: r.photo,
  };
  const guessed = list(r.from_estimate, FIELDS, 'from_estimate');
  if (guessed.length > 0) day.fromEstimate = guessed;
  const khutbah = time('khutbah_min');
  const salah = time('jumuah_salah_min');
  if (khutbah !== undefined) day.khutbah = khutbah;
  if (salah !== undefined) day.jumuahSalah = salah;
  return day;
}
