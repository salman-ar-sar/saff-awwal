import type { SqlConnection, SqlDriver } from './driver';
import { ConstraintError, SchemaTooNewError } from './errors';
import { MIGRATIONS, type Migration } from './migrations';

async function version(c: SqlConnection): Promise<number> {
  const rows = await c.all<{ user_version: number }>('PRAGMA user_version');
  return rows[0]!.user_version;
}

/**
 * Brings the database up to date in one transaction. A newer database is refused before any change.
 * Foreign keys are off while it runs, so a table can be rebuilt (the pragma does nothing inside a
 * transaction), and are all checked before the commit.
 */
export async function migrate(driver: SqlDriver, migrations: readonly Migration[] = MIGRATIONS): Promise<void> {
  const latest = migrations[migrations.length - 1]?.version ?? 0;
  const found = await driver.read(version);
  if (found > latest) throw new SchemaTooNewError(found, latest);
  if (found === latest) return;
  // One queue item, so nothing else can run on the connection while foreign keys are off.
  await driver.read(async (c) => {
    await c.exec('PRAGMA foreign_keys = OFF');
    try {
      await c.exec('BEGIN IMMEDIATE');
      try {
        await apply(c, migrations, latest);
        await c.exec('COMMIT');
      } catch (error) {
        // SQLite may already have rolled back; the original error is the one that matters.
        await c.exec('ROLLBACK').catch(() => undefined);
        throw error;
      }
    } finally {
      await c.exec('PRAGMA foreign_keys = ON');
    }
  });
}

async function apply(c: SqlConnection, migrations: readonly Migration[], latest: number): Promise<void> {
  const current = await version(c); // another opener may have migrated meanwhile
  if (current > latest) throw new SchemaTooNewError(current, latest);
  for (const m of migrations) {
    if (m.version <= current) continue;
    await c.exec(m.sql);
    if (m.seed) await c.exec(m.seed);
    await c.exec(`PRAGMA user_version = ${m.version}`);
  }
  if ((await c.all('PRAGMA foreign_key_check')).length > 0) {
    throw new ConstraintError('Foreign key check failed after migrating');
  }
}

/** Migrate, then switch to WAL. The order matters: WAL rewrites the file header. */
export async function prepareDatabase(driver: SqlDriver): Promise<void> {
  await migrate(driver);
  await driver.read((c) => c.exec('PRAGMA journal_mode = WAL'));
}
