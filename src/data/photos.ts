import { randomUUID } from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';
import { requireNativeModule } from 'expo-modules-core';

import type { MasjidStore } from './contract';

/** A photo on this phone, the right way up. */
export interface Photo { uri: string; width: number; height: number }

const reader = () =>
  requireNativeModule<{ read(uri: string): Promise<{ json: string; photo: string; width: number; height: number }> }>('BoardReader');

const folder = () => new Directory(Paths.document, 'board-photos');
/** Kept, but not in the database yet, so a clean-up in between leaves them alone. */
const saving = new Set<string>();

/** Reads a board on the phone itself. The photo in the result is a new, smaller copy with no location in it. */
export async function readPhoto(uri: string): Promise<{ json: string; photo: Photo }> {
  const { json, photo, width, height } = await reader().read(uri);
  return { json, photo: { uri: photo, width, height } };
}

/** iOS writes the same folder both ways. */
const plain = (uri: string) => uri.replace(/^file:\/\/\/private\//, 'file:///');

/** Deletes a temporary copy. Never anything outside the app's own cache. */
export function discardPhoto(uri: string): void {
  try {
    const file = new File(uri);
    if (plain(uri).startsWith(plain(Paths.cache.uri)) && file.exists) file.delete();
  } catch {
    // The phone clears its own cache.
  }
}

export const photoUri = (name: string) => new File(folder(), name).uri;

/** Keeps the photo while `save` puts its name in the database, and drops it again if that fails. */
export async function keepingPhoto<T>(uri: string, save: (name: string) => Promise<T>): Promise<T> {
  const name = `${randomUUID()}.jpg`;
  const kept = new File(folder(), name);
  saving.add(name);
  try {
    folder().create({ intermediates: true, idempotent: true });
    await new File(uri).copy(kept);
    const result = await save(name);
    discardPhoto(uri);
    return result;
  } catch (error) {
    if (kept.exists) kept.delete();
    throw error;
  } finally {
    saving.delete(name);
  }
}

/** Deletes every kept photo that no saved day uses: after a delete, a replacement, or a save the app did not survive. */
export async function clearPhotos(store: Pick<MasjidStore, 'photoFiles'>): Promise<void> {
  const dir = folder();
  if (!dir.exists) return;
  const wanted = new Set(await store.photoFiles());
  for (const file of dir.list()) {
    if (file instanceof File && !wanted.has(file.name) && !saving.has(file.name)) file.delete();
  }
}
