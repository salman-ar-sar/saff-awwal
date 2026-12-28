import { addNotificationResponseReceivedListener, getLastNotificationResponse } from 'expo-notifications';
import { File, Paths } from 'expo-file-system';
import { getLinkingURL } from 'expo-linking';

import { clockChanges } from '@/alerts/native';

const note = () => new File(Paths.cache, 'opening-last-played.txt');
// Kept beside the database, not in it: the answer is needed before the database is open.
const choice = () => new File(Paths.document, 'opening-when.txt');
const today = () => {
  const d = new Date(); // the phone's own day: this has nothing to do with prayer times
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
};

export type OpeningWhen = 'daily' | 'always';

export function openingWhen(): OpeningWhen {
  try {
    const file = choice();
    return file.exists && file.textSync() === 'always' ? 'always' : 'daily';
  } catch {
    return 'daily';
  }
}

/** Throws if the phone cannot save it. */
export const setOpeningWhen = (when: OpeningWhen): void => choice().writeSync(when);

/**
 * The opening plays the first time the app starts each day, or on every start if the user chose that. Someone who tapped a reminder, a widget or a link came for
 * something, so it never stands in their way. If anything here fails, the app simply opens.
 */
export function shouldPlayOpening(): boolean {
  try {
    if (clockChanges?.openedFromReminder() || getLastNotificationResponse() || getLinkingURL()) return false;
    if (openingWhen() === 'always') return true;
    const file = note();
    return !file.exists || file.textSync() !== today();
  } catch {
    return false;
  }
}

/** The phone may report the tap that opened the app only after the opening has begun. */
export function whenReminderTapped(leave: () => void): () => void {
  const tap = addNotificationResponseReceivedListener(leave);
  return () => tap.remove();
}

export function openingPlayed(): void {
  try {
    note().writeSync(today());
  } catch {
    // It plays again next time. No harm done.
  }
}
