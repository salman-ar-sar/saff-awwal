// Reminder choices, sounds, the alerts the phone holds, and the fasting record.
import type { AlertKind, AlertPref, Uuid } from '@/core/types';

import { requireDate, requireMasjid, type StoreContext } from './base';
import { ALERT_KINDS, isInt } from './check';
import type { MasjidStore, ScheduledAlert, Sound } from './contract';
import type { SqlConnection } from './driver';
import { InvalidInputError } from './errors';

export interface PrefRow {
  alert: AlertKind; enabled: number; lead_min: number; sound: 'silent' | 'beep' | 'adhan' | 'custom'; sound_id: string | null; vibrate: number;
}
export const toPref = (r: PrefRow): AlertPref => ({
  alert: r.alert, enabled: r.enabled === 1, leadMin: r.lead_min, vibrate: r.vibrate === 1,
  soundKey: r.sound === 'custom' ? `custom:${r.sound_id}` : r.sound,
});
const defaultPref = (alert: AlertKind): AlertPref => ({
  alert, enabled: alert.endsWith('.adhan'), leadMin: alert.endsWith('.iqama') ? 10 : 0, soundKey: 'beep', vibrate: true,
});

export async function writePref(c: SqlConnection, masjidId: Uuid, p: AlertPref, at: number): Promise<void> {
  const custom = p.soundKey.startsWith('custom:');
  await c.run(
    `INSERT OR REPLACE INTO reminder_pref (masjid_id, alert, enabled, lead_min, sound, sound_id, vibrate, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [masjidId, p.alert, p.enabled ? 1 : 0, p.leadMin, custom ? 'custom' : p.soundKey, custom ? p.soundKey.slice(7) : null, p.vibrate ? 1 : 0, at]);
}

interface SoundRow { id: string; title: string; file_name: string; duration_ms: number; licence: string | null; source: string | null; bundled: number }
const toSound = (r: SoundRow): Sound => ({
  id: r.id, title: r.title, fileName: r.file_name, durationMs: r.duration_ms, licence: r.licence, source: r.source, bundled: r.bundled === 1,
});

export function remindersStore({ driver, write, now, uuid }: StoreContext) {
  return {
    alertPrefs: (masjidId) =>
      driver.read(async (c) => {
        await requireMasjid(c, masjidId);
        const rows = await c.all<PrefRow>('SELECT * FROM reminder_pref WHERE masjid_id = ?', [masjidId]);
        const chosen = new Map(rows.map((r) => [r.alert, toPref(r)]));
        return ALERT_KINDS.map((kind) => chosen.get(kind) ?? defaultPref(kind));
      }),

    setAlertPref: async (masjidId, input) => {
      const pref = { ...input };
      if (!ALERT_KINDS.includes(pref.alert)) throw new InvalidInputError(`Not an alert: ${pref.alert}`);
      if (!isInt(pref.leadMin, 0, 30)) throw new InvalidInputError(`Bad lead minutes: ${pref.leadMin}`);
      if (!/^(silent|beep|adhan|custom:.+)$/.test(pref.soundKey)) throw new InvalidInputError(`Bad sound: ${pref.soundKey}`);
      return write(async (c) => {
        await requireMasjid(c, masjidId);
        await writePref(c, masjidId, pref, now()); // an unknown custom sound fails the foreign key
        return { result: undefined, changed: true };
      });
    },

    listSounds: async () =>
      (await driver.read((c) => c.all<SoundRow>('SELECT * FROM sound WHERE deleted_at IS NULL ORDER BY title COLLATE NOCASE, id'))).map(toSound),

    addSound: async ({ title, fileName, durationMs, licence = null, source = null, bundled = false }) => {
      if (!title.trim() || !fileName) throw new InvalidInputError('A sound needs a title and a file');
      if (!isInt(durationMs, 1, Number.MAX_SAFE_INTEGER)) throw new InvalidInputError(`Bad duration: ${durationMs}`);
      return write(async (c) => {
        const id = uuid();
        await c.run(
          'INSERT INTO sound (id, title, file_name, duration_ms, licence, source, bundled, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
          [id, title, fileName, durationMs, licence, source, bundled ? 1 : 0, now()]);
        return { result: { id, title, fileName, durationMs, licence, source, bundled }, changed: true };
      });
    },

    deleteSound: (id) =>
      write(async (c) => {
        const [row] = await c.all<SoundRow>('SELECT * FROM sound WHERE id = ?', [id]);
        if (row) {
          await c.run("UPDATE reminder_pref SET sound = 'beep', sound_id = NULL, updated_at = ? WHERE sound_id = ?", [now(), id]);
          await c.run('DELETE FROM sound WHERE id = ?', [id]);
        }
        return { result: row?.file_name ?? null, changed: row !== undefined };
      }),

    scheduledAlerts: () =>
      driver.read((c) =>
        c.all<ScheduledAlert>(
          'SELECT id, masjid_id AS masjidId, fire_at AS fireAt, content_hash AS hash, state FROM scheduled_alert ORDER BY fire_at, id')),

    replaceScheduled: async (rows) => {
      const values = rows.map((r) => [r.id, r.masjidId, r.fireAt, r.hash, r.state]);
      // Not write(): no notification.
      return driver.transaction(async (c) => {
        await c.run('DELETE FROM scheduled_alert');
        for (const row of values) {
          await c.run('INSERT INTO scheduled_alert (id, masjid_id, fire_at, content_hash, state) VALUES (?, ?, ?, ?, ?)', row);
        }
      });
    },

    getFasts: async (from, to) => {
      requireDate(from);
      requireDate(to);
      const rows = await driver.read((c) => c.all<{ service_date: string; completed: number }>(
        'SELECT service_date, completed FROM fast_log WHERE service_date BETWEEN ? AND ? ORDER BY service_date', [from, to]));
      return rows.map((r) => ({ date: r.service_date, completed: r.completed === 1 }));
    },

    setFast: async (date, completed) => {
      requireDate(date);
      return write(async (c) => {
        const value = completed ? 1 : 0;
        const [old] = await c.all<{ completed: number }>('SELECT completed FROM fast_log WHERE service_date = ?', [date]);
        const changed = old?.completed !== value;
        if (changed) await c.run('INSERT OR REPLACE INTO fast_log (service_date, completed, updated_at) VALUES (?, ?, ?)', [date, value, now()]);
        return { result: undefined, changed };
      });
    },
  } satisfies Partial<MasjidStore>;
}
