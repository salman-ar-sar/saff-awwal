import type { BoardScan } from '@/core/scan';
import type { Photo } from '@/data/photos';

/** A board that was read and not saved yet. */
export interface Scan { board: BoardScan; photo: Photo }

/** One scan at a time, handed from the camera to the editor in memory. If the phone closes the app, it is gone, never half saved. */
let current: { id: string; scan: Scan } | null = null;
let count = 0;

export function keepScan(scan: Scan): string {
  const id = String(++count);
  current = { id, scan };
  return id;
}
export const findScan = (id: string | undefined): Scan | null => (current && current.id === id ? current.scan : null);
