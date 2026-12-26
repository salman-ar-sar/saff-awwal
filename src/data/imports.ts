// Scan imports, their photos, and half-reviewed drafts.
import type { Uuid } from '@/core/types';

import { requireMasjid, type StoreContext } from './base';
import type { ImportDraft, MasjidStore } from './contract';
import type { SqlConnection } from './driver';
import { CorruptDataError, InvalidInputError, NotFoundError } from './errors';

// scan_import.updated_at is 0 until a day is saved from it, so a fresh monthly import outlives other saves.
const UNUSED = `id NOT IN (SELECT import_id FROM timetable_day WHERE import_id IS NOT NULL)
  AND id NOT IN (SELECT import_id FROM scan_draft)`;

async function dropImports(c: SqlConnection, where: string, params: string[]): Promise<boolean> {
  const found = await c.all<{ id: string }>(`SELECT id FROM scan_import WHERE ${UNUSED} AND ${where}`, params);
  for (const { id } of found) {
    await c.run('DELETE FROM scan_photo WHERE import_id = ?', [id]);
    await c.run('DELETE FROM scan_import WHERE id = ?', [id]);
  }
  return found.length > 0;
}

/** A photo goes when the last day read from it does, unless a draft still needs it. */
export const dropUnusedPhotos = (c: SqlConnection, masjidId: Uuid) =>
  dropImports(c, "masjid_id = ? AND (kind = 'daily' OR updated_at > 0)", [masjidId]);

export function importsStore({ driver, write, now, uuid }: StoreContext) {
  return {
    createImport: async (masjidId, kind, month, photos) => {
      if (month !== null && !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new InvalidInputError(`Not a month: ${month}`);
      const files = [...photos];
      return write(async (c) => {
        await requireMasjid(c, masjidId);
        await dropImports(c, "masjid_id = ? AND kind = 'monthly' AND updated_at = 0", [masjidId]); // abandoned before any draft
        const id = uuid();
        const at = now();
        await c.run('INSERT INTO scan_import (id, masjid_id, kind, confirmed_month, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 0)',
          [id, masjidId, kind, month, at]);
        for (const [page, file] of files.entries()) {
          await c.run('INSERT INTO scan_photo (id, import_id, page, file_name, created_at) VALUES (?, ?, ?, ?, ?)', [uuid(), id, page, file, at]);
        }
        return { result: id, changed: false };
      });
    },

    saveDraft: async (importId, payload) => {
      const text = JSON.stringify(payload);
      if (text === undefined) throw new InvalidInputError('A draft needs a payload');
      return driver.transaction(async (c) => {
        const [found] = await c.all('SELECT 1 FROM scan_import WHERE id = ?', [importId]);
        if (!found) throw new NotFoundError(importId, 'import');
        await c.run('INSERT OR REPLACE INTO scan_draft (import_id, payload, updated_at) VALUES (?, ?, ?)', [importId, text, now()]);
      });
    },

    getDraft: (masjidId) =>
      driver.read(async (c): Promise<ImportDraft | null> => {
        const [row] = await c.all<{ import_id: string; month: string | null; payload: string; updated_at: number }>(
          `SELECT d.import_id, i.confirmed_month AS month, d.payload, d.updated_at FROM scan_draft d
           JOIN scan_import i ON i.id = d.import_id WHERE i.masjid_id = ? ORDER BY d.updated_at DESC, d.import_id LIMIT 1`, [masjidId]);
        if (!row) return null;
        const photos = await c.all<{ file_name: string }>('SELECT file_name FROM scan_photo WHERE import_id = ? ORDER BY page', [row.import_id]);
        let payload: unknown;
        try {
          payload = JSON.parse(row.payload);
        } catch {
          throw new CorruptDataError(`scan_draft ${row.import_id}: unreadable payload`);
        }
        return { importId: row.import_id, month: row.month, photos: photos.map((p) => p.file_name), payload, updatedAt: row.updated_at };
      }),

    deleteDraft: (importId) =>
      write(async (c) => {
        await c.run('DELETE FROM scan_draft WHERE import_id = ?', [importId]);
        const changed = await dropImports(c, 'id = ?', [importId]);
        return { result: undefined, changed };
      }),
  } satisfies Partial<MasjidStore>;
}
