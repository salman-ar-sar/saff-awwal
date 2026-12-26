/// <reference types="node" />
// Tests only. The app must never import this file.
import { randomUUID } from 'node:crypto';

import type { MasjidStore } from './contract';
import type { SqlDriver } from './driver';
import { prepareDatabase } from './migrate';
import { openNodeDriver } from './nodeDriver';
import { createStore, type StoreDeps } from './store';

export type TestStore = MasjidStore & { driver: SqlDriver; close(): Promise<void> };

/** A real, migrated store: in memory by default, or on a file. */
export async function createTestStore(options: Partial<StoreDeps> & { path?: string } = {}): Promise<TestStore> {
  const driver = openNodeDriver(options.path ?? ':memory:');
  try {
    await prepareDatabase(driver);
  } catch (error) {
    await driver.close();
    throw error;
  }
  const store = createStore(driver, { now: options.now ?? Date.now, uuid: options.uuid ?? randomUUID });
  return { ...store, driver, close: () => driver.close() };
}
