import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import type { Box } from '@/core/types';

import { discardPhoto, type Photo } from './photos';

// In full quality: at 0.95, saved twice, the board reader lost 7 of 116 times on the test photos and once read a wrong one.
const SAVED = { format: SaveFormat.JPEG, compress: 1 };

/** A plain copy the right way up, whose size is the size it is shown at. A camera's own file can be lying on its side. */
export async function uprightCopy(uri: string): Promise<Photo> {
  const { uri: copy, width, height } = await (await ImageManipulator.manipulate(uri).renderAsync()).saveAsync(SAVED);
  return { uri: copy, width, height };
}

/** The part of the photo inside the box, as a new file. Nothing is made smaller, so the reader sees every detail. */
export async function cropped(photo: Photo, box: Box): Promise<string> {
  const originX = Math.round(box.x * photo.width), originY = Math.round(box.y * photo.height);
  const part = ImageManipulator.manipulate(photo.uri).crop({
    originX, originY, width: Math.min(photo.width - originX, Math.round(box.w * photo.width)), height: Math.min(photo.height - originY, Math.round(box.h * photo.height)),
  });
  const { uri } = await (await part.renderAsync()).saveAsync(SAVED);
  discardPhoto(photo.uri);
  return uri;
}
