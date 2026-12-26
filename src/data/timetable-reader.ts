import { requireNativeModule } from 'expo-modules-core';

import type { Box } from '@/core/types';
import type { CellRead, PageText } from '@/core/monthly';

import type { TextReader } from '../../modules/text-reader';
import type { Photo } from './photos';

type Reader = typeof TextReader;
export type PageDigits = Reader['digits'][number];
/** One printed page: its words, and a plain copy of the photo in the cache. */
export interface ReadPage { text: PageText; digits: PageDigits; photo: Photo }

// Asked for when it is needed, so that a screen can be opened on a phone (or in a test) without it.
const reader = () => requireNativeModule<Reader>('TextReader');

/** Android reads the digits 0 to 9 only. */
export const readsArabicDigits = (): boolean => reader().digits.includes('arabic');

/** Reads one page on the phone itself. */
export async function readPage(uri: string): Promise<ReadPage> {
  const { tokens, width, height, photo, digits } = await reader().read(uri);
  return { text: { tokens, width, height }, digits, photo: { uri: photo, width, height } };
}

/** A second, closer look at parts of a page. In the order of `boxes`; null where the box was no use. */
export const readCells = (photo: string, boxes: Box[], digits: PageDigits): Promise<(CellRead | null)[]> =>
  reader().readCells(photo, boxes, digits);
