import { getDocumentAsync } from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import { getCalendars } from 'expo-localization';
import { shareAsync } from 'expo-sharing';
import { Platform } from 'react-native';

import type { EpochMs, ServiceDate } from '@/core/types';
import { isValid, zone } from '@/core/zone';
import { MAX_BACKUP_SIZE } from '@/data/backup';

import { downloads } from './downloads';

const NAME = 'saff-awwal-backup-';

/** The date on this phone at a moment. */
export function phoneDate(at: EpochMs): ServiceDate {
  const tz = getCalendars()[0]?.timeZone;
  return zone.today(tz && isValid(tz) ? tz : 'UTC', at);
}

/**
 * Deletes copies made for sharing earlier. Not done right after sharing: on Android the other app may still be reading
 * the file when the share sheet has closed.
 */
export function clearShared(): void {
  try {
    for (const file of Paths.cache.list()) if (file instanceof File && file.name.startsWith(NAME)) file.delete();
  } catch {
    // The phone clears its own cache.
  }
}

/** Android's share sheet only offers other apps, so there the file can also go straight to Downloads. */
export async function saveBackup(json: string): Promise<void> {
  if (!downloads) throw new Error('Downloads is missing from this build');
  await downloads.save(`${NAME}${phoneDate(Date.now())}.json`, 'application/json', json);
}

/** Hands the backup to the system's share sheet, where the person decides where it goes. */
export async function shareBackup(json: string, title: string): Promise<void> {
  clearShared();
  const file = new File(Paths.cache, `${NAME}${phoneDate(Date.now())}.json`);
  file.create({ overwrite: true });
  file.writeSync(json); // write() is asynchronous: the share sheet could open on an empty file
  // iOS goes by the file's own extension, and would add a second one if told the type.
  await shareAsync(file.uri, Platform.OS === 'android' ? { mimeType: 'application/json', dialogTitle: title } : {});
}

/** The text of a file the person picks. Null when they pick nothing. */
export async function pickBackup(): Promise<{ text: string } | { problem: 'too_large' | 'unreadable' } | null> {
  try {
    // Any type: many apps hand over a .json file without saying that it is one.
    const picked = await getDocumentAsync({ type: '*/*', copyToCacheDirectory: true });
    if (picked.canceled) return null;
    const file = new File(picked.assets[0]!.uri);
    try {
      if (file.size > MAX_BACKUP_SIZE) return { problem: 'too_large' };
      return { text: await file.text() };
    } finally {
      if (file.exists) file.delete(); // the copy, never the original
    }
  } catch {
    return { problem: 'unreadable' };
  }
}
