import { openDatabaseAsync } from 'expo-sqlite';

import { CONNECTION_PRAGMAS, createDriver, type SqlDriver } from './driver';

/**
 * Transactions are BEGIN/COMMIT on this one connection behind the driver's queue. expo-sqlite's
 * withTransactionAsync lets other queries join, and its exclusive variant opens a connection
 * without foreign_keys. useNewConnection keeps a reloaded module from sharing our connection.
 */
export async function openExpoDriver(name: string): Promise<SqlDriver> {
  const db = await openDatabaseAsync(name, { useNewConnection: true });
  await db.execAsync(CONNECTION_PRAGMAS);
  return createDriver({
    exec: (sql) => db.execAsync(sql),
    run: async (sql, params = []) => {
      await db.runAsync(sql, params);
    },
    all: <T>(sql: string, params: (string | number | null)[] = []) => db.getAllAsync<T>(sql, params),
    close: () => db.closeAsync(),
  });
}
