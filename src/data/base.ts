// What the parts of the store share.
import type { ServiceDate, Uuid } from '@/core/types';

import type { AppSettings, Masjid } from './contract';
import type { SqlConnection, SqlDriver } from './driver';
import { CorruptDataError, InvalidInputError, NotFoundError } from './errors';
import { toMasjid, toSettings, type MasjidRow, type SettingsRow } from './rows';

export interface StoreDeps {
  now: () => number; // epoch ms
  uuid: () => Uuid;
}

export interface StoreContext extends StoreDeps {
  driver: SqlDriver;
  /** One transaction; listeners run after the commit, and only if something changed. */
  write<T>(fn: (c: SqlConnection) => Promise<{ result: T; changed: boolean }>): Promise<T>;
}

export const LIVE_DAY = 'masjid_id = ? AND deleted_at IS NULL';

export async function readSettings(c: SqlConnection): Promise<AppSettings> {
  const [row] = await c.all<SettingsRow>('SELECT * FROM app_state WHERE id = 1');
  if (!row) throw new CorruptDataError('The settings row is missing');
  return toSettings(row);
}

export async function findMasjid(c: SqlConnection, id: Uuid): Promise<Masjid | null> {
  const [row] = await c.all<MasjidRow>('SELECT * FROM masjid WHERE id = ? AND deleted_at IS NULL', [id]);
  return row ? toMasjid(row) : null;
}

export async function requireMasjid(c: SqlConnection, id: Uuid): Promise<Masjid> {
  const masjid = await findMasjid(c, id);
  if (!masjid) throw new NotFoundError(id);
  return masjid;
}

export const isDate = (date: unknown): date is ServiceDate => {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const utc = new Date(`${date}T00:00:00Z`);
  return !Number.isNaN(utc.getTime()) && utc.toISOString().slice(0, 10) === date;
};

export function requireDate(date: ServiceDate): void {
  if (!isDate(date)) throw new InvalidInputError(`Not a date: ${date}`);
}
