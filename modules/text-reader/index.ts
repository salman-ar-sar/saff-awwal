import { requireNativeModule } from 'expo-modules-core';

type Digits = 'latin' | 'arabic';
interface Box { x: number; y: number; w: number; h: number }

export interface TextPage {
  /** Words in no particular order. Quads are clockwise from the top left of the text, in 0..1 of the photo. */
  tokens: { text: string; confidence: number; quad: { x: number; y: number }[] }[];
  width: number; height: number;
  /** A copy in the cache with no location in it. The caller deletes it. */
  photo: string;
  /** Pass it on to readCells. */
  digits: Digits;
}
export interface TextCell { text: string; confidence: number; /** The crop as 32 by 24 brightness values. */ grey: number[] }

export const TextReader = requireNativeModule<{
  /** The digits this phone can read. Android reads Latin only: say so before the user photographs an Arabic timetable. */
  digits: Digits[];
  read(uri: string): Promise<TextPage>;
  /** Enlarged crops of `photo`, in the order of `boxes`. Null: the box was too small or outside the photo. */
  readCells(photo: string, boxes: Box[], digits: Digits): Promise<(TextCell | null)[]>;
}>('TextReader');
