import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, Modal, PanResponder, View, type AccessibilityActionEvent, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { cropped, uprightCopy } from '@/data/crop';
import { discardPhoto, type Photo } from '@/data/photos';
import { useLocale } from '@/i18n';
import { spacing, useColors } from '@/theme';

import { dragged, edgesAt, isWhole, WHOLE, type Edge } from './crop-box';

/** How far from a line a finger may land and still take hold of it. */
const REACH = 36;
/** Wide enough to keep the photo's sides out of the strip where Android takes a sideways drag for "back", 40 at most. */
const MARGIN = 44;
const STEP = 0.05;
const EDGES: readonly Edge[] = ['top', 'bottom', 'left', 'right'];
const CORNERS: readonly [Edge, Edge][] = [['top', 'left'], ['top', 'right'], ['bottom', 'left'], ['bottom', 'right']];

interface Props {
  uri: string;
  /** Which photo this is, when there are several. */
  label?: string;
  onDone: (uri: string) => void;
  onClose: () => void;
}

/** Full screen, to keep one part of a photo. `onDone` gets a new file and the caller throws the old one away. */
export function PhotoCrop(props: Props) {
  return (
    // Stays up from one photo to the next: an iPhone may not show a new one while the last is still leaving.
    <Modal visible animationType="fade" onRequestClose={props.onClose} presentationStyle="fullScreen" statusBarTranslucent navigationBarTranslucent>
      <Cropper key={props.uri} {...props} />
    </Modal>
  );
}

function Cropper({ uri, label, onDone, onClose }: Props) {
  const { t, rtl } = useLocale();
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [room, setRoom] = useState({ width: 0, height: 0 });
  const [box, setBox] = useState(WHOLE);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const copy = useRef<Photo | null>(null);
  useEffect(() => {
    let here = true;
    uprightCopy(uri).then((made) => {
      if (!here) return discardPhoto(made.uri);
      copy.current = made;
      setPhoto(made);
    }, () => here && setFailed(true));
    return () => {
      here = false;
      if (copy.current) discardPhoto(copy.current.uri);
    };
  }, [uri]);

  const scale = photo && room.width > 0 ? Math.min((room.width - MARGIN * 2) / photo.width, (room.height - MARGIN * 2) / photo.height) : 0;
  const size = { width: (photo?.width ?? 0) * scale, height: (photo?.height ?? 0) * scale };
  const now = useRef({ box, size });
  useEffect(() => {
    now.current = { box, size };
  });

  /* eslint-disable react-hooks/refs -- read while a finger moves, never to draw */
  const [responder] = useState(() => {
    let from = WHOLE, hold: ReturnType<typeof edgesAt> = null;
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: ({ nativeEvent: { locationX, locationY } }) => {
        const { box: b, size: s } = now.current;
        from = b;
        // Everything drawn on the photo lets touches through, so this is counted from the corner of the view that holds it.
        hold = edgesAt(b, (locationX - MARGIN) / s.width, (locationY - MARGIN) / s.height, REACH / s.width, REACH / s.height);
      },
      onPanResponderMove: (_, { dx, dy }) => {
        const { size: s } = now.current;
        if (hold) setBox(dragged(from, hold, dx / s.width, dy / s.height));
      },
    });
  });
  /* eslint-enable react-hooks/refs */

  const use = async () => {
    if (!photo) return;
    if (isWhole(box)) return onClose();
    setBusy(true);
    try {
      const part = await cropped(photo, box);
      copy.current = null;
      onDone(part);
    } catch {
      setBusy(false);
      setFailed(true);
    }
  };

  const shown = { left: box.x * size.width, top: box.y * size.height, width: box.w * size.width, height: box.h * size.height };
  const shade = (style: ViewStyle) => <View style={[{ position: 'absolute', backgroundColor: 'rgba(0,0,0,0.6)' }, style]} />;
  const cutOff = (edge: Edge) => ({ top: box.y, left: box.x, bottom: 1 - box.y - box.h, right: 1 - box.x - box.w })[edge];
  const nudge = (edge: Edge, { nativeEvent: { actionName } }: AccessibilityActionEvent) => {
    const by = (actionName === 'increment' ? STEP : -STEP) * (edge === 'top' || edge === 'left' ? 1 : -1);
    setBox((b) => dragged(b, [edge], by, by));
  };
  return (
    <View style={{ flex: 1, backgroundColor: '#000', direction: rtl ? 'rtl' : 'ltr', paddingTop: insets.top }} onAccessibilityEscape={onClose}>
      {label && <AppText variant="bodyStrong" tone="onCarpet" style={{ textAlign: 'center', paddingTop: spacing.md }}>{label}</AppText>}
      <AppText variant="label" tone="onCarpet" style={{ textAlign: 'center', padding: spacing.md }}>{t(failed ? 'crop.failed' : 'crop.body')}</AppText>
      {/* A photo is never mirrored, so its sides are counted from the left in Arabic too. */}
      <View style={{ flex: 1, direction: 'ltr', alignItems: 'center', justifyContent: 'center' }} testID="crop" onLayout={(e) => setRoom(e.nativeEvent.layout)}>
        {scale > 0 && photo ? (
          <View style={{ width: size.width + MARGIN * 2, height: size.height + MARGIN * 2, padding: MARGIN }} {...responder.panHandlers}>
            <View pointerEvents="none" style={size}>
              <Image source={{ uri: photo.uri }} fadeDuration={0} style={size} />
              {shade({ left: 0, right: 0, top: 0, height: shown.top })}
              {shade({ left: 0, right: 0, bottom: 0, top: shown.top + shown.height })}
              {shade({ left: 0, width: shown.left, top: shown.top, height: shown.height })}
              {shade({ right: 0, left: shown.left + shown.width, top: shown.top, height: shown.height })}
              <View style={[{ position: 'absolute', borderWidth: 2, borderColor: colors.lightTop }, shown]}>
                {CORNERS.map((corner) => (
                  <View
                    key={corner.join()}
                    style={{
                      position: 'absolute', width: 26, height: 26, borderColor: colors.lightTop, [corner[0]]: -5, [corner[1]]: -5,
                      [corner[0] === 'top' ? 'borderTopWidth' : 'borderBottomWidth']: 6, [corner[1] === 'left' ? 'borderLeftWidth' : 'borderRightWidth']: 6,
                    }}
                  />
                ))}
              </View>
              {EDGES.map((edge) => (
                <View
                  key={edge} accessible accessibilityRole="adjustable" accessibilityLabel={t(`crop.${edge}`)}
                  accessibilityValue={{ text: t('crop.cutOff', { percent: Math.round(cutOff(edge) * 100) }) }}
                  accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]} onAccessibilityAction={(e) => nudge(edge, e)}
                  style={edge === 'top' || edge === 'bottom'
                    ? { position: 'absolute', left: shown.left, width: shown.width, height: 44, top: shown.top + (edge === 'top' ? 0 : shown.height - 44) }
                    : { position: 'absolute', top: shown.top, height: shown.height, width: 44, left: shown.left + (edge === 'left' ? 0 : shown.width - 44) }}
                />
              ))}
            </View>
          </View>
        ) : !failed && <ActivityIndicator color="#fff" />}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: spacing.sm, padding: spacing.md, paddingBottom: spacing.md + insets.bottom }}>
        <Button compact variant="glass" title={t('action.cancel')} disabled={busy} onPress={onClose} />
        <Button compact variant="glass" title={t('scan.zoom.reset')} disabled={busy || isWhole(box)} onPress={() => setBox(WHOLE)} />
        <Button compact variant="light" title={t(isWhole(box) ? 'crop.whole' : 'crop.use')} disabled={!photo} loading={busy} onPress={use} />
      </View>
    </View>
  );
}
