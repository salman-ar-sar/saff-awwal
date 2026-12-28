import { requireOptionalNativeModule } from 'expo-modules-core';

/** modules/clock-changes. Android only. */
export const clockChanges = requireOptionalNativeModule<{
  rearm(): Promise<void>;
  registerTopUp(taskName: string): Promise<void>;
  /** A tap on a reminder brought the app to the front. Known before the first screen is drawn. */
  openedFromReminder(): boolean;
}>('ClockChanges');

/** modules/clock-changes, both phones. createChannel is Android only. */
export const alertSounds = requireOptionalNativeModule<{
  importSound(source: string, name: string, maxMs: number): Promise<{ fileName: string; durationMs: number }>;
  soundExists(fileName: string): Promise<boolean>;
  removeSound(fileName: string): Promise<boolean>;
  createChannel(id: string, name: string, fileName: string, vibrate: boolean): Promise<void>;
}>('AlertSounds');
