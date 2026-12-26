import { useEffect, useRef, useState } from 'react';
import { Animated, Image, Modal, PanResponder, useWindowDimensions, View, type GestureResponderEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { Touch } from '@/components/touch';
import type { Box } from '@/core/types';
import { useLocale } from '@/i18n';
import { continuous, radius, spacing, useColors } from '@/theme';

/** The whole photo, never cropped. Opens large. */
export function PhotoPreview({ uri, height = 190, label }: { uri: string; height?: number; label?: string }) {
  const { t } = useLocale();
  const name = label ?? t('scan.photo');
  const colors = useColors();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Touch
        accessibilityRole="imagebutton" accessibilityLabel={name} accessibilityHint={t('scan.photo.open')} onPress={() => setOpen(true)}
        frame={[{ height, borderRadius: radius.lg, backgroundColor: colors.sunken }, continuous]}
        style={{ flex: 1 }} pressed={{ opacity: 0.85 }}
      >
        <Image source={{ uri }} resizeMode="contain" style={{ flex: 1 }} />
      </Touch>
      {open && <PhotoViewer uri={uri} label={name} onClose={() => setOpen(false)} />}
    </>
  );
}

const LARGEST = 6;
const spread = ({ nativeEvent: { touches } }: GestureResponderEvent) =>
  Math.hypot(touches[0]!.pageX - touches[1]!.pageX, touches[0]!.pageY - touches[1]!.pageY);

/** Full screen, with two fingers to enlarge and one to move. The buttons do the same for anyone who cannot pinch. */
function PhotoViewer({ uri, label, onClose }: { uri: string; label: string; onClose: () => void }) {
  const { t, rtl } = useLocale();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [scale] = useState(() => new Animated.Value(1));
  const [at] = useState(() => new Animated.ValueXY({ x: 0, y: 0 }));
  const now = useRef({ scale: 1, x: 0, y: 0, width, height });
  useEffect(() => {
    Object.assign(now.current, { width, height });
  });

  const [move] = useState(() => (next: { scale: number; x: number; y: number }) => {
    const s = Math.min(LARGEST, Math.max(1, next.scale));
    // The middle of the screen always stays on the photo.
    const [maxX, maxY] = [((s - 1) * now.current.width) / 2, ((s - 1) * now.current.height) / 2];
    Object.assign(now.current, { scale: s, x: Math.min(maxX, Math.max(-maxX, next.x)), y: Math.min(maxY, Math.max(-maxY, next.y)) });
    scale.setValue(s);
    at.setValue({ x: now.current.x, y: now.current.y });
  });
  const zoom = (by: number) => move({ scale: now.current.scale * by, x: now.current.x * by, y: now.current.y * by });

  /* eslint-disable react-hooks/refs -- read while a finger moves, never to draw */
  const [responder] = useState(() => {
    let from = { scale: 1, x: 0, y: 0, dx: 0, dy: 0, spread: 0 };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        from = { ...now.current, dx: 0, dy: 0, spread: 0 };
      },
      onPanResponderMove: (e, { dx, dy, numberActiveTouches }) => {
        const pinch = numberActiveTouches >= 2 && e.nativeEvent.touches.length >= 2 ? spread(e) : 0;
        // A finger put down or lifted starts the move again from here, so the photo never jumps.
        if ((pinch > 0) !== (from.spread > 0)) from = { ...now.current, dx, dy, spread: pinch };
        const by = pinch > 0 ? pinch / from.spread : 1;
        move({ scale: from.scale * by, x: from.x * by + dx - from.dx, y: from.y * by + dy - from.dy });
      },
    });
  });
  /* eslint-enable react-hooks/refs */

  return (
    <Modal visible animationType="fade" onRequestClose={onClose} presentationStyle="fullScreen" statusBarTranslucent navigationBarTranslucent>
      <View style={{ flex: 1, backgroundColor: '#000', direction: rtl ? 'rtl' : 'ltr' }} onAccessibilityEscape={onClose}>
        <View style={{ flex: 1, overflow: 'hidden' }} accessible accessibilityRole="image" accessibilityLabel={label} {...responder.panHandlers}>
          <Animated.Image source={{ uri }} resizeMode="contain" style={{ flex: 1, transform: [...at.getTranslateTransform(), { scale }] }} />
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: spacing.sm, padding: spacing.md, paddingBottom: spacing.md + insets.bottom }}>
          <Button compact variant="glass" title={t('scan.zoom.in')} onPress={() => zoom(1.6)} />
          <Button compact variant="glass" title={t('scan.zoom.out')} onPress={() => zoom(1 / 1.6)} />
          <Button compact variant="glass" title={t('scan.zoom.reset')} onPress={() => move({ scale: 1, x: 0, y: 0 })} />
          <Button compact variant="light" title={t('action.close')} onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}

const STRIP = 68;

/** The part of the board one time was read from, with its neighbours, to compare with what is being typed. */
export function PhotoStrip({ photo, box, label }: { photo: { uri: string; width: number; height: number }; box: Box; label?: string }) {
  const { t } = useLocale();
  const colors = useColors();
  const [width, setWidth] = useState(0);
  // The digits take up a little over half the height.
  const imageHeight = (STRIP * 0.56) / box.h;
  const scale = Math.min(imageHeight / photo.height, 1.5);
  const size = { width: photo.width * scale, height: photo.height * scale };
  const place = (centre: number, whole: number, room: number) => Math.min(0, Math.max(room - whole, room / 2 - centre * whole));
  const left = place(box.x + box.w / 2, size.width, width);
  const top = place(box.y + box.h / 2, size.height, STRIP);
  const pad = 5;
  return (
    <View
      accessible accessibilityRole="image" accessibilityLabel={label ?? t('scan.strip')}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      // A photo is never mirrored, so its position is counted from the left in Arabic too.
      style={[{ height: STRIP, borderRadius: radius.md, overflow: 'hidden', backgroundColor: '#000', direction: 'ltr' }, continuous]}
    >
      {width > 0 && (
        <>
          <Image source={{ uri: photo.uri }} style={{ position: 'absolute', left, top, ...size }} />
          <View
            style={{
              position: 'absolute', left: left + box.x * size.width - pad, top: top + box.y * size.height - pad,
              width: box.w * size.width + pad * 2, height: box.h * size.height + pad * 2,
              borderWidth: 2.5, borderColor: colors.lightTop, borderRadius: 8,
            }}
          />
        </>
      )}
    </View>
  );
}
