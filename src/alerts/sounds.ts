import manifest from '../../assets/sounds/manifest.json';

/** Phones cut or drop a notification sound of 30 seconds or more. */
export const MAX_SOUND_MS = 29_500;

export type BundledKey = 'beep' | 'adhan' | 'adhanFajr';
export interface BundledSound {
  file: string | null; title: string | null; source: string | null; licence: string | null; durationMs: number | null; approved: boolean;
}
/** A row of the `sound` table. `fileName` is what importSound returned: a file in Library/Sounds on iOS, a content URI on Android. */
export interface CustomSound { id: string; title: string; fileName: string }
export type SoundIssue = 'adhan_missing' | 'adhan_unapproved' | 'custom_missing' | 'unknown_sound' | 'too_long';

export const bundledSounds: Record<BundledKey, BundledSound> = manifest.sounds;

export interface ResolvedSound {
  /** The key that will really play. Differs from the one asked for only when `issue` is set. */
  key: string;
  file: string | null;
  title: string | null;
  issue: SoundIssue | null;
}

/** `available` lists custom sounds that are really on this phone (see checkCustomSounds). */
export function resolveSound(key: string, available: CustomSound[], bundled: Record<BundledKey, BundledSound> = bundledSounds): ResolvedSound {
  const instead = (issue: SoundIssue): ResolvedSound => ({ key: 'beep', file: bundled.beep.file, title: null, issue });
  if (key === 'silent') return { key, file: null, title: null, issue: null };
  if (key.startsWith('custom:')) {
    const own = available.find((s) => `custom:${s.id}` === key);
    return own ? { key, file: own.fileName, title: own.title, issue: null } : instead('custom_missing');
  }
  if (key !== 'beep' && key !== 'adhan' && key !== 'adhanFajr') return instead('unknown_sound');
  const sound = bundled[key];
  if (!sound.file) return instead('adhan_missing');
  if (!sound.approved || !sound.licence || !sound.source) return instead('adhan_unapproved');
  if ((sound.durationMs ?? Infinity) > MAX_SOUND_MS) return instead('too_long');
  return { key, file: sound.file, title: null, issue: null };
}
