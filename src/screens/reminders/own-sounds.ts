import { randomUUID } from 'expo-crypto';
import { getDocumentAsync } from 'expo-document-picker';
import { File } from 'expo-file-system';

import { importSound, removeSound, type ImportProblem } from '@/alerts/custom-sounds';
import type { MasjidStore, Sound } from '@/data/contract';
import { reminders } from '@/services/reminders-phone';

/** Null when nothing was picked. */
export async function addOwnSound(store: MasjidStore, untitled: string): Promise<Sound | { problem: ImportProblem } | null> {
  let copy: string | null = null;
  try {
    const picked = await getDocumentAsync({ type: 'audio/*', copyToCacheDirectory: true });
    if (picked.canceled) return null;
    const { uri, name } = picked.assets[0]!;
    copy = uri;
    const added = await importSound(uri, randomUUID());
    if (!added.ok) return { problem: added.problem };
    const { fileName, durationMs } = added;
    try {
      return await store.addSound({ title: name.replace(/\.\w{1,5}$/, '').trim() || untitled, fileName, durationMs });
    } catch (error) {
      await removeSound(fileName);
      throw error;
    }
  } catch {
    return { problem: 'copy_failed' };
  } finally {
    try {
      if (copy) new File(copy).delete(); // the picker's copy, never the original
    } catch {
      // The phone clears its own cache.
    }
  }
}

/** The reminders move to the soft bell first, so that none is left asking for a file that has gone. */
export async function deleteOwnSound(store: MasjidStore, id: string): Promise<void> {
  const file = await store.deleteSound(id);
  await reminders.now();
  if (file) await removeSound(file);
}
