import { randomUUID } from 'expo-crypto';

import type { MasjidStore } from './contract';
import { openExpoDriver } from './expoDriver';
import { prepareDatabase } from './migrate';
import { clearPhotos } from './photos';
import { createStore } from './store';

const DATABASE_NAME = 'saffawwal.db';
let opening: Promise<MasjidStore> | null = null;

async function open(): Promise<MasjidStore> {
  const driver = await openExpoDriver(DATABASE_NAME);
  try {
    await prepareDatabase(driver);
  } catch (error) {
    await driver.close().catch(() => undefined);
    throw error;
  }
  const store = createStore(driver, { now: Date.now, uuid: randomUUID });
  // A photo left over is tried again after the next change, and never stops the app from opening.
  const clear = () => void clearPhotos(store).catch(() => undefined);
  clear();
  store.subscribe(clear);
  return store;
}

/** The app's single store. Rejects with SchemaTooNewError if the data is from a newer app. */
export function openAppStore(): Promise<MasjidStore> {
  opening ??= open().catch((error: unknown) => {
    opening = null; // let a retry try again
    throw error;
  });
  return opening;
}
