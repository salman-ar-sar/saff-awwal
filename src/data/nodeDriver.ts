/// <reference types="node" />
// Tests only. The app must never import this file.
import { DatabaseSync } from 'node:sqlite';

import { CONNECTION_PRAGMAS, createDriver, type SqlDriver } from './driver';

export function openNodeDriver(path: string): SqlDriver {
  const db = new DatabaseSync(path);
  db.exec(CONNECTION_PRAGMAS);
  return createDriver({
    exec: async (sql) => {
      db.exec(sql);
    },
    run: async (sql, params = []) => {
      db.prepare(sql).run(...params);
    },
    all: async <T>(sql: string, params: (string | number | null)[] = []) =>
      db.prepare(sql).all(...params).map((row) => ({ ...row }) as T),
    close: async () => {
      db.close();
    },
  });
}
