import { alertSounds } from './native';
import { MAX_SOUND_MS, type CustomSound } from './sounds';

export type ImportProblem = 'too_long' | 'unreadable' | 'copy_failed';
const PROBLEMS: Record<string, ImportProblem> = { ERR_SOUND_TOO_LONG: 'too_long', ERR_SOUND_UNREADABLE: 'unreadable' };

/**
 * Copies a picked audio file to where the phone can play it from. Save `fileName` and `durationMs` in the `sound` table
 * under the same id, then use the key `custom:<id>`. `source` is the address the file picker returned.
 */
export async function importSound(source: string, id: string): Promise<{ ok: true; fileName: string; durationMs: number } | { ok: false; problem: ImportProblem }> {
  if (!alertSounds) return { ok: false, problem: 'copy_failed' };
  try {
    return { ok: true, ...(await alertSounds.importSound(source, `saff-${id}`, MAX_SOUND_MS)) };
  } catch (error) {
    return { ok: false, problem: PROBLEMS[(error as { code?: string }).code ?? ''] ?? 'copy_failed' };
  }
}

/** Those still on the phone. On Android anyone can delete one from the shared folder. */
export async function checkCustomSounds(sounds: CustomSound[]): Promise<CustomSound[]> {
  const found = await Promise.all(sounds.map((s) => alertSounds?.soundExists(s.fileName).catch(() => false) ?? false));
  return sounds.filter((_, i) => found[i]);
}

/** Refresh the reminders first, so that none still uses it. */
export async function removeSound(fileName: string): Promise<boolean> {
  return (await alertSounds?.removeSound(fileName).catch(() => false)) ?? false;
}
