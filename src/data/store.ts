import type { ServiceDate, Uuid } from '@/core/types';

import { exportBackup, restoreBackup } from './backup';
import { findMasjid, LIVE_DAY, readSettings, requireMasjid, type StoreContext, type StoreDeps } from './base';
import type { DayConflict, MasjidDetails, MasjidStore, StoredDay } from './contract';
import type { SqlConnection, SqlDriver, SqlValue } from './driver';
import { DatesExistError, InvalidInputError, NextActiveRequiredError } from './errors';
import { dropUnusedPhotos, importsStore } from './imports';
import { prefsStore } from './prefs';
import { remindersStore } from './reminders';
import { checkDate, DAY_VALUE_COLUMNS, encodeDay, toDay, toMasjid, type DayRow, type MasjidRow } from './rows';

export type { StoreDeps };

const MASJID_COLUMNS: Record<keyof MasjidDetails, string> = {
  name: 'name', nameAr: 'name_ar', city: 'city', country: 'country', timezone: 'timezone',
  latitude: 'latitude', longitude: 'longitude', locationSource: 'location_source', notes: 'notes',
};
const SETTING_COLUMNS = { theme: 'theme', timeFormat: 'time_format', language: 'language', homeView: 'home_view', ramadanPreview: 'ramadan_preview' } as const;
const DAY_COLUMNS = ['source', 'import_id', ...DAY_VALUE_COLUMNS];
const DAYS = `SELECT *, (SELECT file_name FROM scan_photo p WHERE p.import_id = timetable_day.import_id ORDER BY page LIMIT 1) AS photo
  FROM timetable_day`;

/** Column assignments for the keys present in a patch; anything not in `columns` is ignored. */
function assignments<K extends string>(patch: Partial<Record<K, SqlValue>>, columns: Record<K, string>) {
  const keys = (Object.keys(columns) as K[]).filter((k) => patch[k] !== undefined);
  return { set: keys.map((k) => `${columns[k]} = ?`), params: keys.map((k) => patch[k] as SqlValue) };
}

async function setPointer(c: SqlConnection, id: Uuid | null, now: number): Promise<void> {
  await c.run('UPDATE app_state SET active_masjid_id = ?, updated_at = ? WHERE id = 1', [id, now]);
}

interface LiveDay { id: string; source: DayConflict['source']; import_id: Uuid | null }
async function liveDayIds(c: SqlConnection, masjidId: Uuid, dates: ServiceDate[]): Promise<Map<ServiceDate, LiveDay>> {
  const found = new Map<ServiceDate, LiveDay>();
  for (const date of new Set(dates)) {
    const [row] = await c.all<LiveDay>(
      `SELECT id, source, import_id FROM timetable_day WHERE ${LIVE_DAY} AND service_date = ?`, [masjidId, date]);
    if (row) found.set(date, row);
  }
  return found;
}

/** The import a daily photo belongs to, made on its first save. */
async function importOf(c: SqlConnection, masjidId: Uuid, photo: string, at: number, uuid: () => Uuid): Promise<Uuid> {
  const [found] = await c.all<{ id: Uuid }>(
    'SELECT i.id FROM scan_import i JOIN scan_photo p ON p.import_id = i.id WHERE i.masjid_id = ? AND p.file_name = ?', [masjidId, photo]);
  if (found) return found.id;
  const id = uuid();
  await c.run("INSERT INTO scan_import (id, masjid_id, kind, created_at, updated_at) VALUES (?, ?, 'daily', ?, ?)", [id, masjidId, at, at]);
  await c.run('INSERT INTO scan_photo (id, import_id, page, file_name, created_at) VALUES (?, ?, 0, ?, ?)', [uuid(), id, photo, at]);
  return id;
}

/** Erases a masjid and everything saved for it, children first. The caller has already moved the active pointer. */
async function eraseMasjid(c: SqlConnection, id: Uuid): Promise<void> {
  const imports = 'import_id IN (SELECT id FROM scan_import WHERE masjid_id = ?)';
  await c.run('DELETE FROM timetable_day WHERE masjid_id = ?', [id]); // refers to scan_import
  for (const table of ['scan_draft', 'scan_photo']) await c.run(`DELETE FROM ${table} WHERE ${imports}`, [id]);
  for (const table of ['scan_import', 'day_override', 'iqama_rule', 'adhan_offset', 'scheduled_alert', 'reminder_pref', 'ramadan_pref', 'calc_profile']) {
    await c.run(`DELETE FROM ${table} WHERE masjid_id = ?`, [id]);
  }
  await c.run('DELETE FROM masjid WHERE id = ?', [id]);
}

/** The database must already be migrated (see prepareDatabase). Use one store per database. */
export function createStore(driver: SqlDriver, { now, uuid }: StoreDeps): MasjidStore {
  const listeners = new Set<() => void>();

  /** One transaction; listeners run after the commit, and only if something changed. */
  async function write<T>(fn: (c: SqlConnection) => Promise<{ result: T; changed: boolean }>): Promise<T> {
    const { result, changed } = await driver.transaction(fn);
    if (changed) notify();
    return result;
  }

  function notify(): void {
    for (const listener of [...listeners]) {
      try {
        listener();
      } catch (error) {
        // The write is committed; a failing screen must not make it look unsaved.
        console.error(error);
      }
    }
  }

  async function days(sql: string, params: SqlValue[]): Promise<StoredDay[]> {
    const rows = await driver.read((c) => c.all<DayRow>(sql, params));
    return rows.map(toDay);
  }

  const context: StoreContext = { driver, write, now, uuid };

  return {
    ...prefsStore(context),
    ...remindersStore(context),
    ...importsStore(context),

    exportBackup: () => exportBackup(driver, now()),
    restoreBackup: async (json) => {
      const result = await restoreBackup(driver, json, now());
      if (result.ok) notify();
      return result;
    },

    settings: () => driver.read(readSettings),

    updateSettings: (patch) =>
      write(async (c) => {
        const preview = patch.ramadanPreview === undefined ? undefined : patch.ramadanPreview ? 1 : 0;
        const { set, params } = assignments<keyof typeof SETTING_COLUMNS>({ ...patch, ramadanPreview: preview }, SETTING_COLUMNS);
        if (set.length > 0) {
          await c.run(`UPDATE app_state SET ${set.join(', ')}, updated_at = ? WHERE id = 1`, [...params, now()]);
        }
        return { result: await readSettings(c), changed: set.length > 0 };
      }),

    listMasjids: async () => {
      const rows = await driver.read((c) =>
        c.all<MasjidRow>(`SELECT m.* FROM masjid m JOIN app_state a ON a.id = 1 WHERE m.deleted_at IS NULL
          ORDER BY (m.id IS a.active_masjid_id) DESC, m.name COLLATE NOCASE, m.name, m.id`));
      return rows.map(toMasjid);
    },

    getMasjid: (id) => driver.read((c) => findMasjid(c, id)),

    createMasjid: (details) =>
      write(async (c) => {
        const id = uuid();
        const at = now();
        const keys = Object.keys(MASJID_COLUMNS) as (keyof MasjidDetails)[];
        await c.run(
          `INSERT INTO masjid (id, ${keys.map((k) => MASJID_COLUMNS[k]).join(', ')}, created_at, updated_at)
           VALUES (${Array(keys.length + 3).fill('?').join(', ')})`,
          [id, ...keys.map((k) => details[k] ?? null), at, at]);
        if ((await readSettings(c)).activeMasjidId === null) await setPointer(c, id, at);
        return { result: await requireMasjid(c, id), changed: true };
      }),

    updateMasjid: (id, patch) =>
      write(async (c) => {
        await requireMasjid(c, id);
        const { set, params } = assignments<keyof MasjidDetails>(patch, MASJID_COLUMNS);
        if (set.length > 0) {
          await c.run(`UPDATE masjid SET ${set.join(', ')}, updated_at = ? WHERE id = ?`, [...params, now(), id]);
        }
        return { result: await requireMasjid(c, id), changed: set.length > 0 };
      }),

    setActive: (id) =>
      write(async (c) => {
        await requireMasjid(c, id);
        const changed = (await readSettings(c)).activeMasjidId !== id;
        if (changed) await setPointer(c, id, now());
        return { result: undefined, changed };
      }),

    deleteMasjid: (id, nextActive) =>
      write(async (c) => {
        await requireMasjid(c, id);
        // nextActive only matters when the masjid being deleted is the active one.
        if ((await readSettings(c)).activeMasjidId === id) {
          if (nextActive === null) {
            const others = await c.all('SELECT 1 FROM masjid WHERE id <> ? AND deleted_at IS NULL LIMIT 1', [id]);
            if (others.length > 0) throw new NextActiveRequiredError();
          } else {
            if (nextActive === id) throw new InvalidInputError('nextActive is the masjid being deleted');
            await requireMasjid(c, nextActive);
          }
          await setPointer(c, nextActive, now());
        }
        await eraseMasjid(c, id);
        return { result: undefined, changed: true };
      }),

    getDay: async (masjidId, date) =>
      (await days(`${DAYS} WHERE ${LIVE_DAY} AND service_date = ?`, [masjidId, date]))[0] ?? null,

    history: async (masjidId, opts = {}) => {
      const { excludeDate, limit } = opts;
      if (limit !== undefined && !(Number.isInteger(limit) && limit >= 0)) {
        throw new InvalidInputError(`Bad limit: ${limit}`);
      }
      return days(
        `${DAYS} WHERE ${LIVE_DAY} AND service_date IS NOT ? ORDER BY service_date DESC LIMIT ?`,
        [masjidId, excludeDate ?? null, limit ?? -1]);
    },

    nearestDay: async (masjidId, date) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new InvalidInputError(`Not a date: ${date}`);
      checkDate(date);
      const found = await days(
        `${DAYS} WHERE ${LIVE_DAY} AND service_date <> ?
         ORDER BY abs(julianday(service_date) - julianday(?)), service_date LIMIT 1`,
        [masjidId, date, date]);
      return found[0] ?? null;
    },

    conflicts: (masjidId, dates) =>
      driver.read(async (c) => {
        const found = await liveDayIds(c, masjidId, dates);
        return [...found].map(([date, row]) => ({ date, source: row.source })).sort((a, b) => a.date.localeCompare(b.date));
      }),

    saveDays: async (masjidId, input) => {
      const dates = input.map((d) => d.date);
      const repeated = dates.filter((d, i) => dates.indexOf(d) !== i);
      if (repeated.length > 0) throw new InvalidInputError(`Date given twice: ${[...new Set(repeated)].join(', ')}`);
      dates.forEach(checkDate);
      // Encoded now, so later edits to the caller's objects cannot change what is written.
      const encoded = input.map((d) => ({
        date: d.date, ifExists: d.ifExists, photo: d.photo ?? null, keepPhoto: !!d.keepPhoto, importId: d.importId ?? null, source: d.source, values: encodeDay(d),
      }));

      return write(async (c) => {
        await requireMasjid(c, masjidId);
        const existing = await liveDayIds(c, masjidId, dates);
        const blocked = encoded.filter((d) => d.ifExists === 'stop' && existing.has(d.date)).map((d) => d.date);
        if (blocked.length > 0) throw new DatesExistError(blocked);

        for (const id of new Set(encoded.map((d) => d.importId))) {
          const [owner] = await c.all<{ masjid_id: string }>('SELECT masjid_id FROM scan_import WHERE id = ?', [id]);
          if (owner && owner.masjid_id !== masjidId) throw new InvalidInputError('That import belongs to another masjid');
        }

        const saved: ServiceDate[] = [];
        const used = new Set<Uuid>();
        const skipped: ServiceDate[] = [];
        const at = now();
        for (const day of encoded) {
          const old = existing.get(day.date);
          if (old && day.ifExists !== 'replace') {
            skipped.push(day.date);
            continue;
          }
          const importId = old && day.keepPhoto ? old.import_id : day.photo === null ? day.importId : await importOf(c, masjidId, day.photo, at, uuid);
          const values = [day.source, importId, ...day.values];
          if (!old) {
            await c.run(
              `INSERT INTO timetable_day (id, masjid_id, service_date, ${DAY_COLUMNS.join(', ')}, confirmed_at, created_at, updated_at)
               VALUES (${Array(DAY_COLUMNS.length + 6).fill('?').join(', ')})`,
              [uuid(), masjidId, day.date, ...values, at, at, at]);
          } else {
            await c.run(
              `UPDATE timetable_day SET ${DAY_COLUMNS.map((col) => `${col} = ?`).join(', ')}, confirmed_at = ?, updated_at = ? WHERE id = ?`,
              [...values, at, at, old.id]);
          }
          saved.push(day.date);
          if (importId !== null) used.add(importId);
        }
        for (const id of used) await c.run('UPDATE scan_import SET updated_at = ? WHERE id = ?', [at, id]);
        await dropUnusedPhotos(c, masjidId);
        return { result: { saved, skipped }, changed: saved.length > 0 };
      });
    },

    deleteDay: (masjidId, date) =>
      write(async (c) => {
        const old = (await liveDayIds(c, masjidId, [date])).get(date);
        if (old) {
          const at = now();
          await c.run('UPDATE timetable_day SET deleted_at = ?, updated_at = ?, import_id = NULL WHERE id = ?', [at, at, old.id]);
          await dropUnusedPhotos(c, masjidId);
        }
        return { result: undefined, changed: old !== undefined };
      }),

    photoFiles: async () =>
      (await driver.read((c) => c.all<{ file_name: string }>('SELECT DISTINCT file_name FROM scan_photo'))).map((r) => r.file_name),

    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
