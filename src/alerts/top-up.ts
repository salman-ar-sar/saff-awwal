import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';

import { clockChanges } from './native';

const TASK = 'saff-top-up';
const EVERY_MIN = 12 * 60;

/**
 * Plans the next days while the app is closed. Call at the top level of a file loaded before expo-router: the phone
 * starts the JavaScript without any screen, so a definition inside a route is never reached.
 */
export function defineTopUp(refresh: () => Promise<unknown>): void {
  TaskManager.defineTask(TASK, async () => {
    try {
      await refresh();
      return 1; // BackgroundTaskResult.Success. Importing it would load a module Android does not have.
    } catch {
      return 2; // Failed
    }
  });
}

/** Call at each start. False where the phone does not allow it: the "open the app" alert still covers that. */
export async function registerTopUp(): Promise<boolean> {
  try {
    if (Platform.OS === 'android') {
      if (!clockChanges) return false;
      await clockChanges.registerTopUp(TASK);
      return true;
    }
    const BackgroundTask = await import('expo-background-task');
    if ((await BackgroundTask.getStatusAsync()) !== BackgroundTask.BackgroundTaskStatus.Available) return false;
    await BackgroundTask.registerTaskAsync(TASK, { minimumInterval: EVERY_MIN });
    return true;
  } catch {
    return false;
  }
}
