import { getLastNotificationResponse } from 'expo-notifications';
import { File, Paths } from 'expo-file-system';
import { getLinkingURL } from 'expo-linking';

const note = () => new File(Paths.cache, 'opening-last-played.txt');
const today = () => {
  const d = new Date(); // the phone's own day: this has nothing to do with prayer times
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
};

/**
 * The opening plays the first time the app starts each day. Someone who tapped a reminder, a widget or a link came for
 * something, so it never stands in their way. If anything here fails, the app simply opens.
 */
export function shouldPlayOpening(): boolean {
  try {
    if (getLastNotificationResponse() || getLinkingURL()) return false;
    const file = note();
    return !file.exists || file.textSync() !== today();
  } catch {
    return false;
  }
}

export function openingPlayed(): void {
  try {
    note().write(today());
  } catch {
    // It plays again next time. No harm done.
  }
}
