// A masjid's settings: calculation, Hijri, overrides, Iqama rules and Ramadan.
import { countryCode } from '@/core/place/country';
import type { Follows, IqamaRule, MasjidFacts, OverrideField, ServiceDate, UserCalcChoices, Uuid } from '@/core/types';

import { LIVE_DAY, readSettings, requireDate, requireMasjid, type StoreContext } from './base';
import { CHOICE_CHECKS, IQAMA_TARGETS, isFollows, isInt, LAST_MINUTE, OVERRIDE_FIELDS } from './check';
import type { MasjidStore, RamadanSettings } from './contract';
import type { SqlConnection } from './driver';
import { CorruptDataError, InvalidInputError } from './errors';
import { toChoices, toDay, type CalcRow, type DayRow } from './rows';

export async function readChoices(c: SqlConnection, masjidId: Uuid): Promise<UserCalcChoices> {
  const [row] = await c.all<CalcRow>('SELECT * FROM calc_profile WHERE masjid_id = ?', [masjidId]);
  return row ? toChoices(row) : {};
}

export async function writeChoices(c: SqlConnection, masjidId: Uuid, v: UserCalcChoices, at: number): Promise<void> {
  const columns = ['user_method', 'user_fajr_angle', 'user_isha_mode', 'user_isha_angle', 'user_isha_interval', 'user_asr', 'user_high_lat', 'user_polar', 'user_ramadan_isha', 'updated_at'];
  await c.run(
    `INSERT INTO calc_profile (masjid_id, ${columns.join(', ')}) VALUES (?, ${columns.map(() => '?').join(', ')})
     ON CONFLICT(masjid_id) DO UPDATE SET ${columns.map((n) => `${n} = excluded.${n}`).join(', ')}`,
    [masjidId, v.method ?? null, v.fajrAngle ?? null, v.isha?.mode ?? null,
      v.isha?.mode === 'angle' ? v.isha.angle : null, v.isha?.mode === 'interval' ? v.isha.minutes : null,
      v.asr ?? null, v.highLatitude ?? null, v.polar ?? null,
      v.ramadanIsha === undefined ? null : v.ramadanIsha ? 1 : 0, at]);
}

export async function readFollows(c: SqlConnection, masjidId: Uuid): Promise<Follows | null> {
  const [row] = await c.all<CalcRow>('SELECT * FROM calc_profile WHERE masjid_id = ?', [masjidId]);
  if (!row?.follows) return null;
  const follows: unknown = JSON.parse(row.follows);
  if (!isFollows(follows)) throw new CorruptDataError(`calc_profile ${masjidId}: unreadable follows`);
  return follows;
}
export async function writeFollows(c: SqlConnection, masjidId: Uuid, v: Follows | null, at: number): Promise<void> {
  await c.run(`INSERT INTO calc_profile (masjid_id, follows, updated_at) VALUES (?, ?, ?)
    ON CONFLICT(masjid_id) DO UPDATE SET follows = excluded.follows, updated_at = excluded.updated_at`, [masjidId, v && JSON.stringify(v), at]);
}

interface RamadanRow {
  suhoor_before_fajr_min: number; taraweeh_kind: 'fixed' | 'after_isha' | null; taraweeh_min: number | null;
  rakats: 8 | 20 | null; notes: string | null;
}
export async function readRamadan(c: SqlConnection, masjidId: Uuid): Promise<RamadanSettings | null> {
  const [r] = await c.all<RamadanRow>('SELECT * FROM ramadan_pref WHERE masjid_id = ?', [masjidId]);
  if (!r) return null;
  return {
    suhoorBeforeFajr: r.suhoor_before_fajr_min,
    taraweeh: r.taraweeh_kind === null ? null : { kind: r.taraweeh_kind, minutes: r.taraweeh_min! },
    rakats: r.rakats, notes: r.notes,
  };
}
export async function writeRamadan(c: SqlConnection, masjidId: Uuid, v: RamadanSettings, at: number): Promise<void> {
  await c.run(
    `INSERT OR REPLACE INTO ramadan_pref (masjid_id, suhoor_before_fajr_min, taraweeh_kind, taraweeh_min, rakats, notes, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [masjidId, v.suhoorBeforeFajr, v.taraweeh?.kind ?? null, v.taraweeh?.minutes ?? null, v.rakats, v.notes, at]);
}
const NO_RAMADAN: RamadanSettings = { suhoorBeforeFajr: 0, taraweeh: null, rakats: null, notes: null };

export interface IqamaRow {
  id: string; prayer: (typeof IQAMA_TARGETS)[number]; kind: 'gap' | 'fixed'; value_min: number | null; suggestion_dismissed_at: number | null;
}
export async function readIqamaRules(c: SqlConnection, masjidId: Uuid): Promise<MasjidFacts['iqamaRules']> {
  const rows = await c.all<IqamaRow>(`SELECT * FROM iqama_rule WHERE ${LIVE_DAY}`, [masjidId]);
  const rules: MasjidFacts['iqamaRules'] = {};
  for (const r of rows) {
    rules[r.prayer] = {
      ...(r.kind === 'gap' ? { kind: 'gap', minutes: r.value_min } : { kind: 'fixed', at: r.value_min! }),
      ...(r.suggestion_dismissed_at === null ? {} : { suggestionDismissedAt: r.suggestion_dismissed_at }),
    };
  }
  return rules;
}

async function readOverrides(c: SqlConnection, masjidId: Uuid, date?: ServiceDate) {
  const rows = await c.all<{ service_date: string; field: OverrideField; value_min: number }>(
    `SELECT service_date, field, value_min FROM day_override WHERE ${LIVE_DAY} AND service_date = coalesce(?, service_date)
     ORDER BY service_date, field`, [masjidId, date ?? null]);
  return rows.map((r) => {
    if (!Number.isInteger(r.value_min)) throw new CorruptDataError(`day_override ${r.service_date}: unreadable ${r.field}`);
    return { date: r.service_date, field: r.field, at: r.value_min };
  });
}

export function prefsStore({ driver, write, now, uuid }: StoreContext) {
  const forMasjid = <T>(masjidId: Uuid, fn: (c: SqlConnection) => Promise<T>) =>
    driver.read(async (c) => {
      await requireMasjid(c, masjidId);
      return fn(c);
    });

  async function liveRule(c: SqlConnection, masjidId: Uuid, target: string): Promise<IqamaRow | undefined> {
    if (!(IQAMA_TARGETS as readonly string[]).includes(target)) throw new InvalidInputError(`Not an Iqama: ${target}`);
    await requireMasjid(c, masjidId);
    return (await c.all<IqamaRow>(`SELECT * FROM iqama_rule WHERE ${LIVE_DAY} AND prayer = ?`, [masjidId, target]))[0];
  }
  async function insertRule(c: SqlConnection, masjidId: Uuid, target: string, kind: string, value: number | null, dismissed: number | null) {
    const at = now();
    await c.run(
      `INSERT INTO iqama_rule (id, masjid_id, prayer, kind, value_min, suggestion_dismissed_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, [uuid(), masjidId, target, kind, value, dismissed, at, at]);
  }

  type Entries = [OverrideField, number | null][];
  function overrideEntries(date: ServiceDate, patch: Partial<Record<OverrideField, number | null>>): Entries {
    requireDate(date);
    const entries = Object.entries(patch).filter(([, v]) => v !== undefined) as Entries;
    for (const [field, value] of entries) {
      if (!OVERRIDE_FIELDS.includes(field)) throw new InvalidInputError(`Not a time: ${field}`);
      if (value !== null && !isInt(value, 0, LAST_MINUTE)) throw new InvalidInputError(`Bad ${field}: ${value}`);
    }
    return entries;
  }
  /** Returns whether anything changed. */
  async function putOverrides(c: SqlConnection, masjidId: Uuid, date: ServiceDate, entries: Entries): Promise<boolean> {
    const old = new Map((await readOverrides(c, masjidId, date)).map((o) => [o.field, o.at]));
    const at = now();
    let changed = false;
    for (const [field, value] of entries) {
      if ((old.get(field) ?? null) === value) continue;
      changed = true;
      if (value === null) {
        await c.run(`UPDATE day_override SET deleted_at = ?, updated_at = ? WHERE ${LIVE_DAY} AND service_date = ? AND field = ?`,
          [at, at, masjidId, date, field]);
      } else {
        await c.run(
          `INSERT INTO day_override (id, masjid_id, service_date, field, value_min, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(masjid_id, service_date, field) WHERE deleted_at IS NULL
           DO UPDATE SET value_min = excluded.value_min, updated_at = excluded.updated_at`,
          [uuid(), masjidId, date, field, value, at, at]);
      }
    }
    return changed;
  }

  function checkedRule(rule: IqamaRule | null) {
    const value = rule === null ? null : rule.kind === 'gap' ? rule.minutes : rule.at;
    const kind = rule?.kind ?? 'gap';
    const ok = kind === 'gap' ? value === null || isInt(value, 0, LAST_MINUTE) : kind === 'fixed' && isInt(value, 0, LAST_MINUTE);
    if (!ok) throw new InvalidInputError(`Bad Iqama rule: ${JSON.stringify(rule)}`);
    return { kind, value, remove: rule === null };
  }
  /** Returns whether anything changed. */
  async function putRule(c: SqlConnection, masjidId: Uuid, target: string, { kind, value, remove }: ReturnType<typeof checkedRule>): Promise<boolean> {
    const old = await liveRule(c, masjidId, target);
    const at = now();
    if (!old) {
      if (remove) return false;
      await insertRule(c, masjidId, target, kind, value, null);
    } else if (remove && old.suggestion_dismissed_at === null) {
      await c.run('UPDATE iqama_rule SET deleted_at = ?, updated_at = ? WHERE id = ?', [at, at, old.id]);
    } else {
      // A dismissed suggestion stays dismissed, so "automatic" keeps the row with the default rule.
      if (old.kind === kind && old.value_min === value) return false;
      await c.run('UPDATE iqama_rule SET kind = ?, value_min = ?, updated_at = ? WHERE id = ?', [kind, value, at, old.id]);
    }
    return true;
  }

  return {
    calcChoices: (id) => forMasjid(id, (c) => readChoices(c, id)),

    setCalcChoices: async (masjidId, patch) => {
      const keys = (Object.keys(CHOICE_CHECKS) as (keyof UserCalcChoices)[]).filter((k) => patch[k] !== undefined);
      for (const k of keys) {
        if (patch[k] !== null && !CHOICE_CHECKS[k](patch[k])) throw new InvalidInputError(`Bad ${k}: ${JSON.stringify(patch[k])}`);
      }
      const wanted = copyOf(patch);
      return write(async (c) => {
        await requireMasjid(c, masjidId);
        const before = await readChoices(c, masjidId);
        const next: Record<string, unknown> = { ...before };
        for (const k of keys) {
          if (wanted[k] === null) delete next[k];
          else next[k] = wanted[k];
        }
        const changed = keys.some((k) => JSON.stringify(next[k]) !== JSON.stringify(before[k]));
        if (changed) await writeChoices(c, masjidId, next, now());
        return { result: next as UserCalcChoices, changed };
      });
    },

    setHijri: async (masjidId, { offset, advanceAtMaghrib }) => {
      if (!isInt(offset, -3, 3)) throw new InvalidInputError(`Bad Hijri offset: ${offset}`);
      return write(async (c) => {
        const old = await requireMasjid(c, masjidId);
        const changed = old.hijriOffset !== offset || old.hijriAdvanceAtMaghrib !== advanceAtMaghrib;
        if (changed) {
          await c.run('UPDATE masjid SET hijri_offset = ?, hijri_advance_at_maghrib = ?, updated_at = ? WHERE id = ?',
            [offset, advanceAtMaghrib ? 1 : 0, now(), masjidId]);
        }
        return { result: undefined, changed };
      });
    },

    facts: (masjidId) =>
      driver.read(async (c): Promise<MasjidFacts> => {
        const m = await requireMasjid(c, masjidId);
        const days = await c.all<DayRow>(`SELECT * FROM timetable_day WHERE ${LIVE_DAY} ORDER BY service_date`, [masjidId]);
        const ramadan = (await readRamadan(c, masjidId)) ?? NO_RAMADAN;
        return {
          id: m.id, timezone: m.timezone, lat: m.latitude, lon: m.longitude, country: countryCode(m.country, m.timezone),
          hijri: { offset: m.hijriOffset, advanceAtMaghrib: m.hijriAdvanceAtMaghrib },
          ramadan: {
            suhoorBeforeFajr: ramadan.suhoorBeforeFajr, taraweeh: ramadan.taraweeh,
            preview: (await readSettings(c)).ramadanPreview!,
          },
          choices: await readChoices(c, masjidId),
          follows: await readFollows(c, masjidId),
          history: days.map((row) => {
            const { id: _id, confirmedAt: _at, photo: _photo, acceptedWarnings: _warnings, ...day } = toDay(row);
            return day;
          }),
          overrides: await readOverrides(c, masjidId),
          iqamaRules: await readIqamaRules(c, masjidId),
        };
      }),

    overridesFor: (masjidId, date) =>
      forMasjid(masjidId, async (c) =>
        Object.fromEntries((await readOverrides(c, masjidId, date)).map((o) => [o.field, o.at]))),

    setOverrides: async (masjidId, date, patch) => {
      const entries = overrideEntries(date, patch);
      return write(async (c) => {
        await requireMasjid(c, masjidId);
        return { result: undefined, changed: await putOverrides(c, masjidId, date, entries) };
      });
    },

    setIqamaRule: async (masjidId, target, rule) => {
      const checked = checkedRule(rule);
      return write(async (c) => ({ result: undefined, changed: await putRule(c, masjidId, target, checked) }));
    },

    follow: async (masjidId, follows, iqamas) => {
      if (!isFollows(follows)) throw new InvalidInputError(`Bad method: ${JSON.stringify(follows)}`);
      const rules = Object.entries(iqamas.rules).map(([target, rule]) => [target, checkedRule(rule)] as const);
      const days = Object.entries(iqamas.days).map(([date, patch]) => [date, overrideEntries(date, patch)] as const);
      return write(async (c) => {
        await requireMasjid(c, masjidId);
        await writeFollows(c, masjidId, follows, now());
        for (const [target, rule] of rules) await putRule(c, masjidId, target, rule);
        for (const [date, entries] of days) await putOverrides(c, masjidId, date, entries);
        return { result: undefined, changed: true };
      });
    },
    unfollow: (masjidId) =>
      write(async (c) => {
        await requireMasjid(c, masjidId);
        const changed = (await readFollows(c, masjidId)) !== null;
        if (changed) await writeFollows(c, masjidId, null, now());
        return { result: undefined, changed };
      }),

    dismissIqamaSuggestion: (masjidId, target) =>
      write(async (c) => {
        const old = await liveRule(c, masjidId, target);
        const at = now();
        if (!old) await insertRule(c, masjidId, target, 'gap', null, at);
        else await c.run('UPDATE iqama_rule SET suggestion_dismissed_at = ?, updated_at = ? WHERE id = ?', [at, at, old.id]);
        return { result: undefined, changed: true };
      }),

    ramadanPrefs: (masjidId) => forMasjid(masjidId, async (c) => (await readRamadan(c, masjidId)) ?? NO_RAMADAN),

    setRamadanPrefs: async (masjidId, patch) => {
      const given = copyOf(patch);
      if (given.suhoorBeforeFajr !== undefined && !isInt(patch.suhoorBeforeFajr, 0, 60)) {
        throw new InvalidInputError(`Bad Suhoor minutes: ${patch.suhoorBeforeFajr}`);
      }
      const t = patch.taraweeh;
      if (t && !isInt(t.minutes, 0, t.kind === 'fixed' ? LAST_MINUTE : 360)) throw new InvalidInputError(`Bad Taraweeh minutes: ${t.minutes}`);
      return write(async (c) => {
        await requireMasjid(c, masjidId);
        const before = (await readRamadan(c, masjidId)) ?? NO_RAMADAN;
        const next = { ...before, ...given };
        const changed = JSON.stringify(next) !== JSON.stringify(before);
        if (changed) await writeRamadan(c, masjidId, next, now());
        return { result: next, changed };
      });
    },
  } satisfies Partial<MasjidStore>;
}

/** A copy taken now, so later edits to the caller's object change nothing. Undefined keys are dropped. */
const copyOf = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
