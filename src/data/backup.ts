// A backup is readable JSON of what the person typed or confirmed. Photos, custom sounds, fitted values,
// scheduled alerts and scan drafts are left out. Restoring checks the whole file before touching anything.
import { isValid } from '@/core/zone';
import type { AlertPref, Follows, IqamaTarget, OverrideField, UserCalcChoices } from '@/core/types';

import app from '../../app.json';
import { isDate, readSettings } from './base';
import { ALERT_KINDS, CHOICE_CHECKS, EVENTS, IQAMA_TARGETS, isFollows, LAST_MINUTE, OVERRIDE_FIELDS, PRAYERS } from './check';
import type { AppSettings, BackupProblem, MasjidDetails, MissingSound, RamadanSettings, RestoreResult } from './contract';
import type { SqlConnection, SqlDriver } from './driver';
import { readChoices, readFollows, readIqamaRules, readRamadan, writeChoices, writeFollows, writeRamadan } from './prefs';
import { toPref, writePref, type PrefRow } from './reminders';
import { DAY_FIELDS, DAY_VALUE_COLUMNS, encodeDay, toDay, toMasjid, type DayInput, type DayRow, type MasjidRow } from './rows';

const FORMAT = 'saff-awwal-backup';
/** 2 added fromEstimate to days, and 3 the method a masjid follows. Older files do not have them. */
const VERSION = 3;
export const MAX_BACKUP_SIZE = 20 * 1024 * 1024;
const MAX_PROBLEMS = 50;

const pad = (n: number) => String(n).padStart(2, '0');
/** 1460 is "00:20+1": twenty past midnight, on the next date. */
const clock = (at: number) => `${pad(Math.floor(at / 60) % 24)}:${pad(at % 60)}${at >= 1440 ? '+1' : ''}`;
const stamp = (ms: number) => new Date(ms).toISOString();
const clocks = <K extends string>(times: Partial<Record<K, number>>, keys: readonly K[]) =>
  Object.fromEntries(keys.filter((k) => times[k] !== undefined).map((k) => [k, clock(times[k]!)]));

// ---- Export ----

async function exportMasjid(c: SqlConnection, row: MasjidRow, titles: Map<string, string>) {
  const { id, hijriOffset, hijriAdvanceAtMaghrib, ...details } = toMasjid(row);
  const live = 'masjid_id = ? AND deleted_at IS NULL';
  const days = (await c.all<DayRow>(`SELECT * FROM timetable_day WHERE ${live} ORDER BY service_date`, [id])).map(toDay);
  const overrides = await c.all<{ service_date: string; field: OverrideField; value_min: number }>(
    `SELECT service_date, field, value_min FROM day_override WHERE ${live} ORDER BY service_date`, [id]);
  const byDate = new Map<string, Partial<Record<OverrideField, number>>>();
  for (const o of overrides) byDate.set(o.service_date, { ...byDate.get(o.service_date), [o.field]: o.value_min });
  const rules = await readIqamaRules(c, id);
  const prefs = new Map((await c.all<PrefRow>('SELECT * FROM reminder_pref WHERE masjid_id = ?', [id])).map((r) => [r.alert, toPref(r)]));
  const ramadan = await readRamadan(c, id);

  return {
    id,
    ...details,
    hijri: { offset: hijriOffset, advanceAtMaghrib: hijriAdvanceAtMaghrib },
    calculation: await readChoices(c, id),
    follows: await readFollows(c, id),
    days: days.map((d) => ({
      date: d.date, source: d.source, confirmedAt: stamp(d.confirmedAt),
      adhan: clocks(d.adhan, EVENTS), iqama: clocks(d.iqama, PRAYERS),
      ...clocks({ khutbah: d.khutbah, jumuahSalah: d.jumuahSalah }, ['khutbah', 'jumuahSalah']),
      estimatedAdhans: d.estimatedAdhans, acceptedWarnings: d.acceptedWarnings,
      ...(d.fromEstimate && { fromEstimate: d.fromEstimate }),
    })),
    overrides: [...byDate].map(([date, times]) => ({ date, times: clocks(times, OVERRIDE_FIELDS) })),
    iqamaRules: Object.fromEntries(IQAMA_TARGETS.flatMap((target) => {
      const r = rules[target];
      if (!r) return [];
      const rule = r.kind === 'gap' ? { kind: r.kind, minutes: r.minutes } : { kind: r.kind, at: clock(r.at) };
      const dismissed = r.suggestionDismissedAt;
      return [[target, dismissed === undefined ? rule : { ...rule, suggestionDismissedAt: stamp(dismissed) }]];
    })),
    reminders: ALERT_KINDS.flatMap((kind) => {
      const p = prefs.get(kind);
      if (!p) return [];
      const title = titles.get(p.soundKey.slice(7));
      return [{
        alert: p.alert, enabled: p.enabled, minutesBefore: p.leadMin, sound: p.soundKey,
        ...(p.soundKey.startsWith('custom:') && title !== undefined ? { soundTitle: title } : {}), vibrate: p.vibrate,
      }];
    }),
    ramadan: ramadan && {
      suhoorMinutesBeforeFajr: ramadan.suhoorBeforeFajr,
      taraweeh: ramadan.taraweeh?.kind === 'fixed'
        ? { kind: 'fixed', at: clock(ramadan.taraweeh.minutes) }
        : ramadan.taraweeh,
      rakats: ramadan.rakats,
      notes: ramadan.notes,
    },
  };
}

export function exportBackup(driver: SqlDriver, now: number): Promise<string> {
  return driver.read(async (c) => {
    const { activeMasjidId, ...settings } = await readSettings(c);
    const titles = new Map((await c.all<{ id: string; title: string }>('SELECT id, title FROM sound')).map((s) => [s.id, s.title]));
    const masjids = [];
    for (const row of await c.all<MasjidRow>('SELECT * FROM masjid WHERE deleted_at IS NULL ORDER BY name, id')) {
      masjids.push(await exportMasjid(c, row, titles));
    }
    const fasts = await c.all<{ service_date: string; completed: number }>('SELECT * FROM fast_log ORDER BY service_date');
    return JSON.stringify({
      format: FORMAT, version: VERSION, exportedAt: stamp(now), appVersion: app.expo.version,
      settings, activeMasjid: activeMasjidId, masjids,
      fasts: fasts.map((f) => ({ date: f.service_date, completed: f.completed === 1 })),
    }, null, 2);
  });
}

// ---- Reading ----

interface ParsedMasjid {
  id: string; details: MasjidDetails; hijri: { offset: number; advanceAtMaghrib: boolean }; choices: UserCalcChoices; follows: Follows | null;
  days: (DayInput & { date: string; source: string; confirmedAt: number })[];
  overrides: { date: string; field: OverrideField; at: number }[];
  rules: { target: IqamaTarget; kind: 'gap' | 'fixed'; value: number | null; dismissed: number | null }[];
  reminders: (AlertPref & { soundTitle: string | null })[];
  ramadan: RamadanSettings | null;
}
interface Parsed {
  exportedAt: string; settings: Omit<AppSettings, 'activeMasjidId'>; active: string | null;
  masjids: ParsedMasjid[]; fasts: { date: string; completed: boolean }[];
}

type Obj = Record<string, unknown>;

/** Each reader notes what is wrong and returns a stand-in, so one pass finds every problem. */
function reader(problems: BackupProblem[]) {
  const bad = (path: string, code: string) => {
    if (problems.length < MAX_PROBLEMS) problems.push({ path, code });
  };
  const object = (v: unknown, path: string, required: readonly string[], optional: readonly string[] = []): Obj => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) {
      bad(path, 'wrong_type');
      return {};
    }
    for (const key of Object.keys(v)) {
      if (['__proto__', 'constructor', 'prototype'].includes(key)) bad(`${path}.${key}`, 'forbidden_key');
      else if (!required.includes(key) && !optional.includes(key)) bad(`${path}.${key}`, 'unknown_field');
    }
    for (const key of required) if (!Object.prototype.hasOwnProperty.call(v, key)) bad(`${path}.${key}`, 'missing');
    return v as Obj;
  };
  // A missing value was already reported by object().
  const list = (v: unknown, path: string): unknown[] => {
    if (Array.isArray(v)) return v;
    if (v !== undefined) bad(path, 'wrong_type');
    return [];
  };
  const value = <T>(v: unknown, path: string, ok: boolean, code: string, fallback: T): T => {
    if (ok) return v as T;
    if (v !== undefined) bad(path, code);
    return fallback;
  };
  const text = (v: unknown, path: string, max = 100_000): string =>
    value(v, path, typeof v === 'string' && v.length <= max && !v.includes('\0'), 'wrong_type', '');
  const textOrNull = (v: unknown, path: string, max?: number) => (v === null || v === undefined ? null : text(v, path, max));
  const bool = (v: unknown, path: string) => value(v, path, typeof v === 'boolean', 'wrong_type', false);
  const number = (v: unknown, path: string, min: number, max: number, whole = true): number => {
    if (typeof v !== 'number') return value(v, path, false, 'wrong_type', min);
    return value(v, path, v >= min && v <= max && (!whole || Number.isInteger(v)), 'out_of_range', min);
  };
  const oneOf = <T extends string | number>(v: unknown, path: string, options: readonly T[]): T =>
    value(v, path, (options as readonly unknown[]).includes(v), 'bad_value', options[0]!);
  const date = (v: unknown, path: string) => value(v, path, isDate(v), 'bad_date', '');
  const time = (v: unknown, path: string): number => {
    const m = typeof v === 'string' ? /^([01]\d|2[0-3]):([0-5]\d)(\+1)?$/.exec(v) : null;
    const at = m ? Number(m[1]) * 60 + Number(m[2]) + (m[3] ? 1440 : 0) : NaN;
    if (at >= 0 && at <= LAST_MINUTE) return at;
    if (v !== undefined) bad(path, 'bad_time');
    return 0;
  };
  const times = <K extends string>(v: unknown, path: string, keys: readonly K[], required = false): Partial<Record<K, number>> => {
    const o = object(v, path, required ? keys : [], required ? [] : keys);
    const out: Partial<Record<K, number>> = {};
    for (const k of keys) if (Object.prototype.hasOwnProperty.call(o, k)) out[k] = time(o[k], `${path}.${k}`);
    return out;
  };
  const instant = (v: unknown, path: string): number => {
    const ms = typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(v) ? Date.parse(v) : NaN;
    if (ms >= 0) return ms;
    if (v !== undefined) bad(path, 'bad_date');
    return 0;
  };
  const unique = () => {
    const seen = new Set<string>();
    return (key: string, path: string) => {
      if (seen.has(key)) bad(path, 'duplicate');
      seen.add(key);
    };
  };
  return { bad, object, list, text, textOrNull, bool, number, oneOf, date, time, times, instant, unique };
}
type Reader = ReturnType<typeof reader>;

function readDay(r: Reader, v: unknown, path: string): ParsedMasjid['days'][number] {
  const o = r.object(v, path, ['date', 'source', 'confirmedAt', 'adhan', 'iqama', 'estimatedAdhans', 'acceptedWarnings'], ['khutbah', 'jumuahSalah', 'fromEstimate']);
  const before = r.times(o.adhan, `${path}.adhan`, EVENTS, true);
  const iqama = r.times(o.iqama, `${path}.iqama`, PRAYERS);
  const day = {
    date: r.date(o.date, `${path}.date`),
    source: r.oneOf(o.source, `${path}.source`, ['manual', 'daily_scan', 'monthly_scan', 'copy', 'estimate_confirmed']),
    confirmedAt: r.instant(o.confirmedAt, `${path}.confirmedAt`),
    adhan: before as DayInput['adhan'],
    iqama,
    ...(o.khutbah === undefined ? {} : { khutbah: r.time(o.khutbah, `${path}.khutbah`) }),
    ...(o.jumuahSalah === undefined ? {} : { jumuahSalah: r.time(o.jumuahSalah, `${path}.jumuahSalah`) }),
    estimatedAdhans: r.list(o.estimatedAdhans, `${path}.estimatedAdhans`).map((e, i) => r.oneOf(e, `${path}.estimatedAdhans[${i}]`, EVENTS)),
    ...(o.fromEstimate === undefined ? {} : {
      fromEstimate: r.list(o.fromEstimate, `${path}.fromEstimate`).map((f, i) => r.oneOf(f, `${path}.fromEstimate[${i}]`, DAY_FIELDS)),
    }),
    acceptedWarnings: r.list(o.acceptedWarnings, `${path}.acceptedWarnings`).map((w, i) => r.oneOf(w, `${path}.acceptedWarnings[${i}]`, [
      'missing_adhan', 'out_of_order', 'iqama_before_adhan', 'salah_before_khutbah', 'gap_over_90', 'iqama_after_next_adhan', 'jump_over_15',
    ] as const)),
  };
  // The database's own rules.
  EVENTS.forEach((e, i) => {
    const previous = EVENTS[i - 1];
    if (previous && before[e]! <= before[previous]!) r.bad(`${path}.adhan.${e}`, 'order');
  });
  for (const p of PRAYERS) if (iqama[p] !== undefined && iqama[p] < before[p]!) r.bad(`${path}.iqama.${p}`, 'order');
  if (day.khutbah !== undefined && day.jumuahSalah !== undefined && day.jumuahSalah < day.khutbah) r.bad(`${path}.jumuahSalah`, 'order');
  return day;
}

function readMasjid(r: Reader, v: unknown, path: string): ParsedMasjid {
  const o = r.object(v, path, [
    'id', 'name', 'nameAr', 'city', 'country', 'timezone', 'latitude', 'longitude', 'locationSource', 'notes',
    'hijri', 'calculation', 'days', 'overrides', 'iqamaRules', 'reminders', 'ramadan',
  ], ['follows']);
  const follows = o.follows ?? null;
  if (follows !== null && !isFollows(follows)) r.bad(`${path}.follows`, 'bad_value');
  const id = r.text(o.id, `${path}.id`, 64);
  if (o.id !== undefined && !/^[A-Za-z0-9_-]+$/.test(id)) r.bad(`${path}.id`, 'bad_value');
  const name = r.text(o.name, `${path}.name`);
  if (o.name !== undefined && !name.trim()) r.bad(`${path}.name`, 'bad_value');
  const timezone = r.text(o.timezone, `${path}.timezone`, 100);
  if (o.timezone !== undefined && !isValid(timezone)) r.bad(`${path}.timezone`, 'bad_zone');
  const latitude = o.latitude === null ? null : r.number(o.latitude, `${path}.latitude`, -90, 90, false);
  const longitude = o.longitude === null ? null : r.number(o.longitude, `${path}.longitude`, -180, 180, false);
  const locationSource = o.locationSource === null ? null : r.oneOf(o.locationSource, `${path}.locationSource`, ['gps', 'manual', 'city', 'maps'] as const);
  if ((latitude === null) !== (longitude === null) || (latitude === null) !== (locationSource === null)) r.bad(`${path}.latitude`, 'bad_value');

  const hijri = r.object(o.hijri, `${path}.hijri`, ['offset', 'advanceAtMaghrib']);

  const keys = Object.keys(CHOICE_CHECKS) as (keyof UserCalcChoices)[];
  const choices = r.object(o.calculation, `${path}.calculation`, [], keys);
  for (const k of keys) {
    if (Object.prototype.hasOwnProperty.call(choices, k) && !CHOICE_CHECKS[k](choices[k])) r.bad(`${path}.calculation.${k}`, 'bad_value');
  }

  const dates = r.unique();
  const days = r.list(o.days, `${path}.days`).map((d, i) => {
    const day = readDay(r, d, `${path}.days[${i}]`);
    dates(day.date, `${path}.days[${i}].date`);
    return day;
  });

  const overridden = r.unique();
  const overrides = r.list(o.overrides, `${path}.overrides`).flatMap((v2, i) => {
    const at = `${path}.overrides[${i}]`;
    const entry = r.object(v2, at, ['date', 'times']);
    const date = r.date(entry.date, `${at}.date`);
    overridden(date, `${at}.date`);
    const found = r.times(entry.times, `${at}.times`, OVERRIDE_FIELDS);
    return (Object.keys(found) as OverrideField[]).map((field) => ({ date, field, at: found[field]! }));
  });

  const ruleObject = r.object(o.iqamaRules, `${path}.iqamaRules`, [], IQAMA_TARGETS);
  const rules = IQAMA_TARGETS.filter((t) => Object.prototype.hasOwnProperty.call(ruleObject, t)).map((target) => {
    const at = `${path}.iqamaRules.${target}`;
    const fixed = (ruleObject[target] as Obj | null)?.kind === 'fixed';
    const rule = r.object(ruleObject[target], at, ['kind', fixed ? 'at' : 'minutes'], ['suggestionDismissedAt']);
    const kind = r.oneOf(rule.kind, `${at}.kind`, ['gap', 'fixed'] as const);
    const value = fixed ? r.time(rule.at, `${at}.at`) : rule.minutes === null ? null : r.number(rule.minutes, `${at}.minutes`, 0, LAST_MINUTE);
    const dismissed = rule.suggestionDismissedAt === undefined ? null : r.instant(rule.suggestionDismissedAt, `${at}.suggestionDismissedAt`);
    return { target, kind, value, dismissed };
  });

  const alerts = r.unique();
  const reminders = r.list(o.reminders, `${path}.reminders`).map((v2, i) => {
    const at = `${path}.reminders[${i}]`;
    const p = r.object(v2, at, ['alert', 'enabled', 'minutesBefore', 'sound', 'vibrate'], ['soundTitle']);
    const alert = r.oneOf(p.alert, `${at}.alert`, ALERT_KINDS);
    alerts(alert, `${at}.alert`);
    const soundKey = r.text(p.sound, `${at}.sound`, 200);
    if (p.sound !== undefined && !/^(silent|beep|adhan|custom:.+)$/.test(soundKey)) r.bad(`${at}.sound`, 'bad_value');
    return {
      alert, soundKey, soundTitle: r.textOrNull(p.soundTitle, `${at}.soundTitle`),
      enabled: r.bool(p.enabled, `${at}.enabled`), leadMin: r.number(p.minutesBefore, `${at}.minutesBefore`, 0, 30),
      vibrate: r.bool(p.vibrate, `${at}.vibrate`),
    };
  });

  let ramadan: RamadanSettings | null = null;
  if (o.ramadan !== null && o.ramadan !== undefined) {
    const at = `${path}.ramadan`;
    const m = r.object(o.ramadan, at, ['suhoorMinutesBeforeFajr', 'taraweeh', 'rakats', 'notes']);
    let taraweeh: RamadanSettings['taraweeh'] = null;
    if (m.taraweeh !== null && m.taraweeh !== undefined) {
      const fixed = (m.taraweeh as Obj).kind === 'fixed';
      const t = r.object(m.taraweeh, `${at}.taraweeh`, ['kind', fixed ? 'at' : 'minutes']);
      taraweeh = {
        kind: r.oneOf(t.kind, `${at}.taraweeh.kind`, ['fixed', 'after_isha'] as const),
        minutes: fixed ? r.time(t.at, `${at}.taraweeh.at`) : r.number(t.minutes, `${at}.taraweeh.minutes`, 0, 360),
      };
    }
    ramadan = {
      suhoorBeforeFajr: r.number(m.suhoorMinutesBeforeFajr, `${at}.suhoorMinutesBeforeFajr`, 0, 60),
      taraweeh,
      rakats: m.rakats === null ? null : r.oneOf(m.rakats, `${at}.rakats`, [8, 20] as const),
      notes: r.textOrNull(m.notes, `${at}.notes`),
    };
  }

  return {
    id,
    details: {
      name, timezone, latitude, longitude, locationSource,
      nameAr: r.textOrNull(o.nameAr, `${path}.nameAr`), city: r.textOrNull(o.city, `${path}.city`),
      country: r.textOrNull(o.country, `${path}.country`), notes: r.textOrNull(o.notes, `${path}.notes`),
    },
    hijri: {
      offset: r.number(hijri.offset, `${path}.hijri.offset`, -3, 3),
      advanceAtMaghrib: r.bool(hijri.advanceAtMaghrib, `${path}.hijri.advanceAtMaghrib`),
    },
    choices: choices as UserCalcChoices, follows: follows as Follows | null,
    days, overrides, rules, reminders, ramadan,
  };
}

function parse(json: string): { problems: BackupProblem[]; data: Parsed | null } {
  const fail = (code: string, path = '$') => ({ problems: [{ path, code }], data: null });
  if (json.length > MAX_BACKUP_SIZE) return fail('too_large');
  let root: unknown;
  try {
    root = JSON.parse(json);
  } catch {
    return fail('not_json');
  }
  const head = root as { format?: unknown; version?: unknown } | null;
  if (typeof head !== 'object' || head === null || head.format !== FORMAT) return fail('wrong_format', '$.format');
  // A newer file may differ in any way, so nothing else in it is judged.
  if (typeof head.version === 'number' && head.version > VERSION) return fail('newer_version', '$.version');
  if (head.version !== 1 && head.version !== 2 && head.version !== VERSION) return fail('bad_value', '$.version');

  const problems: BackupProblem[] = [];
  const r = reader(problems);
  const o = r.object(root, '$', ['format', 'version', 'exportedAt', 'appVersion', 'settings', 'activeMasjid', 'masjids', 'fasts']);
  r.instant(o.exportedAt, '$.exportedAt');
  r.text(o.appVersion, '$.appVersion', 50);
  const s = r.object(o.settings, '$.settings', ['theme', 'timeFormat', 'language', 'homeView', 'ramadanPreview']);
  const settings = {
    theme: r.oneOf(s.theme, '$.settings.theme', ['system', 'light', 'dark'] as const),
    timeFormat: r.oneOf(s.timeFormat, '$.settings.timeFormat', ['system', '12h', '24h'] as const),
    language: r.oneOf(s.language, '$.settings.language', ['system', 'en', 'ar'] as const),
    homeView: r.oneOf(s.homeView, '$.settings.homeView', ['front_row', 'day_line'] as const),
    ramadanPreview: r.bool(s.ramadanPreview, '$.settings.ramadanPreview'),
  };
  const ids = r.unique();
  const masjids = r.list(o.masjids, '$.masjids').map((m, i) => {
    const masjid = readMasjid(r, m, `$.masjids[${i}]`);
    ids(masjid.id, `$.masjids[${i}].id`);
    return masjid;
  });
  const active = o.activeMasjid === null ? null : r.text(o.activeMasjid, '$.activeMasjid', 64);
  if (active === null ? masjids.length > 0 : !masjids.some((m) => m.id === active)) r.bad('$.activeMasjid', 'dangling_id');
  const fasted = r.unique();
  const fasts = r.list(o.fasts, '$.fasts').map((f, i) => {
    const at = `$.fasts[${i}]`;
    const entry = r.object(f, at, ['date', 'completed']);
    const date = r.date(entry.date, `${at}.date`);
    fasted(date, `${at}.date`);
    return { date, completed: r.bool(entry.completed, `${at}.completed`) };
  });

  if (problems.length > 0) return { problems, data: null };
  return { problems, data: { exportedAt: o.exportedAt as string, settings, active, masjids, fasts } };
}

export interface BackupSummary { masjids: number; days: number; from: string | null; to: string | null; exportedAt: string }

/** For the confirmation screen. Reads nothing and changes nothing. */
export function checkBackup(json: string): { problems: BackupProblem[]; summary: BackupSummary | null } {
  const { problems, data } = parse(json);
  if (!data) return { problems, summary: null };
  const dates = data.masjids.flatMap((m) => m.days.map((d) => d.date)).sort();
  return {
    problems,
    summary: {
      masjids: data.masjids.length, days: dates.length, from: dates[0] ?? null, to: dates[dates.length - 1] ?? null,
      exportedAt: data.exportedAt,
    },
  };
}

// ---- Restore ----

/** Children first. Custom sounds stay on the phone, and so does the list of alerts it holds, so they can be cancelled. */
async function eraseAll(c: SqlConnection): Promise<void> {
  for (const table of ['timetable_day', 'day_override', 'iqama_rule', 'adhan_offset', 'scan_draft', 'scan_photo', 'scan_import',
    'reminder_pref', 'ramadan_pref', 'calc_profile', 'fast_log']) {
    await c.run(`DELETE FROM ${table}`);
  }
  await c.run('UPDATE app_state SET active_masjid_id = NULL WHERE id = 1');
  await c.run('DELETE FROM masjid');
}

async function insert(c: SqlConnection, table: string, row: Record<string, string | number | null>): Promise<void> {
  const columns = Object.keys(row);
  await c.run(`INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`, Object.values(row));
}

export async function restoreBackup(driver: SqlDriver, json: string, now: number): Promise<RestoreResult> {
  const { problems, data } = parse(json);
  if (!data) return { ok: false, problems };
  return driver.transaction(async (c) => {
    await eraseAll(c);
    const sounds = new Set((await c.all<{ id: string }>('SELECT id FROM sound WHERE deleted_at IS NULL')).map((s) => s.id));
    const missingSounds: MissingSound[] = [];
    const stamps = { created_at: now, updated_at: now };
    let n = 0;
    const rowId = () => `restored-${now}-${++n}`;

    for (const m of data.masjids) {
      const d = m.details;
      await insert(c, 'masjid', {
        id: m.id, name: d.name, name_ar: d.nameAr, city: d.city, country: d.country, timezone: d.timezone,
        latitude: d.latitude, longitude: d.longitude, location_source: d.locationSource, notes: d.notes,
        hijri_offset: m.hijri.offset, hijri_advance_at_maghrib: m.hijri.advanceAtMaghrib ? 1 : 0, ...stamps,
      });
      if (Object.keys(m.choices).length > 0) await writeChoices(c, m.id, m.choices, now);
      if (m.follows) await writeFollows(c, m.id, m.follows, now);
      for (const day of m.days) {
        const values = encodeDay(day);
        await insert(c, 'timetable_day', {
          id: rowId(), masjid_id: m.id, service_date: day.date, source: day.source,
          ...Object.fromEntries(DAY_VALUE_COLUMNS.map((name, i) => [name, values[i]!])), confirmed_at: day.confirmedAt, ...stamps,
        });
      }
      for (const o of m.overrides) {
        await insert(c, 'day_override', { id: rowId(), masjid_id: m.id, service_date: o.date, field: o.field, value_min: o.at, ...stamps });
      }
      for (const rule of m.rules) {
        await insert(c, 'iqama_rule', {
          id: rowId(), masjid_id: m.id, prayer: rule.target, kind: rule.kind, value_min: rule.value,
          suggestion_dismissed_at: rule.dismissed, ...stamps,
        });
      }
      for (const { soundTitle, ...pref } of m.reminders) {
        if (pref.soundKey.startsWith('custom:') && !sounds.has(pref.soundKey.slice(7))) {
          missingSounds.push({ masjid: d.name, alert: pref.alert, title: soundTitle });
          pref.soundKey = 'beep';
        }
        await writePref(c, m.id, pref, now);
      }
      if (m.ramadan) await writeRamadan(c, m.id, m.ramadan, now);
    }

    for (const fast of data.fasts) {
      await insert(c, 'fast_log', { service_date: fast.date, completed: fast.completed ? 1 : 0, updated_at: now });
    }
    const s = data.settings;
    await c.run(
      `UPDATE app_state SET active_masjid_id = ?, theme = ?, time_format = ?, language = ?, home_view = ?, ramadan_preview = ?, updated_at = ?
       WHERE id = 1`,
      [data.active, s.theme, s.timeFormat, s.language, s.homeView, s.ramadanPreview ? 1 : 0, now]);
    return { ok: true, missingSounds };
  });
}
