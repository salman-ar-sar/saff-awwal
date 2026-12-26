import { useState, type ReactNode } from 'react';
import { Image, ScrollView, View } from 'react-native';

import type { Box } from '@/core/types';
import type { Photo } from '@/data/photos';
import { continuous, radius } from '@/theme';

/** The photo at one scale, seen through a window. A photo is never mirrored, so it is placed from the left in Arabic too. */
function Window({ photo, scale, left, top, width, height, children }: { photo: Photo; scale: number; left: number; top: number; width: number; height: number; children?: ReactNode }) {
  return (
    <View style={{ width, height, overflow: 'hidden', direction: 'ltr' }}>
      <Image source={{ uri: photo.uri }} fadeDuration={0} style={{ position: 'absolute', left, top, width: photo.width * scale, height: photo.height * scale }} />
      {children}
    </View>
  );
}

const frame = [{ borderRadius: radius.md, overflow: 'hidden', backgroundColor: '#000' }, continuous] as const;
const ROW = 44;

/** One printed line, end to end. Wider than a phone at a size that can be read, so it slides. */
export function PhotoRow({ photo, box, label }: { photo: Photo; box: Box; label: string }) {
  const [room, setRoom] = useState(0);
  const line = { width: Math.max(1, box.w * photo.width), height: Math.max(1, box.h * photo.height) };
  // Tall enough to read, and at least as wide as the screen where that does not make it huge.
  const scale = Math.max(ROW / line.height, Math.min(room / line.width, (ROW * 1.5) / line.height));
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label} onLayout={(e) => setRoom(e.nativeEvent.layout.width)} style={[...frame, { direction: 'ltr', minHeight: ROW }]}>
      {room > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <Window photo={photo} scale={scale} left={-box.x * photo.width * scale} top={-box.y * photo.height * scale} width={line.width * scale} height={line.height * scale} />
        </ScrollView>
      )}
    </View>
  );
}

/** One part of a page, as wide as there is room for. */
export function PhotoArea({ photo, box, label }: { photo: Photo; box: Box; label: string }) {
  const [room, setRoom] = useState(0);
  const pad = 0.012;
  const [x, y] = [Math.max(0, box.x - pad), Math.max(0, box.y - pad)];
  const [w, h] = [Math.min(1, box.x + box.w + pad) - x, Math.min(1, box.y + box.h + pad) - y];
  const scale = room / Math.max(1, w * photo.width);
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label} onLayout={(e) => setRoom(e.nativeEvent.layout.width)} style={[...frame, { direction: 'ltr', minHeight: 60 }]}>
      {room > 0 && <Window photo={photo} scale={scale} left={-x * photo.width * scale} top={-y * photo.height * scale} width={room} height={h * photo.height * scale} />}
    </View>
  );
}

/** The top of one column, with its heading and a little of its neighbours. */
export function PhotoColumn({ photo, box, label }: { photo: Photo; box: Box; label: string }) {
  const [width, height, heading] = [112, 148, 40];
  const scale = width / Math.max(1, box.w * 1.7 * photo.width);
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label} style={frame}>
      <Window
        photo={photo} scale={scale} width={width} height={height}
        left={width / 2 - (box.x + box.w / 2) * photo.width * scale} top={Math.min(0, heading - box.y * photo.height * scale)}
      />
    </View>
  );
}
