import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, KeyboardAvoidingView, Modal, PanResponder, Platform, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useKeyboardOpen } from '@/hooks/use-keyboard-open';
import { useLocale } from '@/i18n';
import { continuous, maxWidth, radius, spacing, useColors } from '@/theme';

import { AppText } from './app-text';
import { IconButton } from './icon-button';
import { useSideInsets } from './screen';

interface SheetProps {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  /** fit: sits at the bottom, as tall as its content. full: for long or searchable lists. */
  size?: 'fit' | 'full';
  /** Lists that scroll themselves turn this off. */
  scroll?: boolean;
  /** While something that cannot be stopped is running, the sheet stays until it is known how that ended. */
  locked?: boolean;
  /** Narrower for a calendar on a small phone. */
  margin?: number;
}

export function Sheet({ visible, title, onClose, children, size = 'fit', scroll = true, locked = false, margin }: SheetProps) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardOpen();
  const side = useSideInsets(margin);
  const { t, rtl } = useLocale();
  const full = size === 'full';
  const android = Platform.OS === 'android';
  // iOS shows a full sheet as a card below the status bar; Android fills the window.
  const top = full && android ? insets.top : 0;
  const bottom = spacing.lg + (keyboard ? 0 : insets.bottom);
  const close = () => {
    if (!locked) onClose();
  };
  const { offset, drag } = useDragToClose(close);
  return (
    <Modal
      visible={visible}
      onRequestClose={close}
      transparent={!full}
      animationType={full ? 'slide' : 'fade'}
      presentationStyle={full ? 'pageSheet' : 'overFullScreen'}
      allowSwipeDismissal={!locked}
      navigationBarTranslucent
      statusBarTranslucent
    >
      {/*
        A modal is a new native window. It does not inherit the app's direction, and on Android its window runs under
        the keyboard, so it makes room itself. On iOS lists do that with automaticallyAdjustKeyboardInsets.
      */}
      <KeyboardAvoidingView
        enabled={android || !full}
        behavior="padding"
        style={{ flex: 1, direction: rtl ? 'rtl' : 'ltr', justifyContent: 'flex-end', backgroundColor: full ? colors.background : colors.scrim }}
      >
        {!full && <Pressable style={{ flex: 1 }} onPress={close} accessible={false} importantForAccessibility="no" />}
        <Animated.View
          accessibilityViewIsModal
          onAccessibilityEscape={close}
          style={[
            { backgroundColor: full ? colors.background : colors.dock, paddingTop: top, width: '100%', maxWidth, alignSelf: 'center' },
            full ? { flex: 1 } : { maxHeight: '88%', borderTopStartRadius: radius.sheet, borderTopEndRadius: radius.sheet, transform: [{ translateY: offset }] },
            continuous,
          ]}
        >
          <View {...(!full && drag)}>
            {!full && <SheetHandle />}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, ...side, paddingEnd: spacing.md, paddingTop: full ? spacing.md : 0, paddingBottom: spacing.sm }}>
              <AppText variant="heading" style={{ flex: 1 }}>{title}</AppText>
              <IconButton icon="close" look="raised" label={t('action.close')} disabled={locked} onPress={close} />
            </View>
          </View>
          {scroll ? (
            <ScrollView
              style={{ flexGrow: full ? 1 : 0 }}
              keyboardShouldPersistTaps="handled"
              automaticallyAdjustKeyboardInsets={full && !android}
              contentContainerStyle={{ ...side, paddingBottom: bottom, gap: spacing.lg }}
            >
              {children}
            </ScrollView>
          ) : (
            <View style={{ ...side, gap: spacing.lg, ...(full ? { flex: 1 } : { paddingBottom: bottom }) }}>{children}</View>
          )}
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** Decorative: the Close button does the same for anyone who cannot drag. */
export function SheetHandle() {
  const colors = useColors();
  const android = Platform.OS === 'android';
  return (
    <View
      accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={{
        width: android ? 32 : 36, height: android ? 4 : 5, borderRadius: 2.5, backgroundColor: colors.textMuted, opacity: android ? 1 : 0.45,
        alignSelf: 'center', marginTop: 10, marginBottom: spacing.md,
      }}
    />
  );
}

/** Pulling the top of a sheet down far enough closes it; less than that and it goes back. */
function useDragToClose(close: () => void) {
  const latest = useRef(close);
  useEffect(() => {
    latest.current = close;
  });
  const [offset] = useState(() => new Animated.Value(0));
  /* eslint-disable react-hooks/refs -- read when a drag ends, never to draw */
  const [responder] = useState(() =>
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, { dy, dx }) => dy > 6 && dy > Math.abs(dx),
      onPanResponderMove: (_, { dy }) => offset.setValue(Math.max(0, dy)),
      onPanResponderRelease: (_, { dy, vy }) => {
        if (dy > 90 || (dy > 30 && vy > 0.8)) latest.current();
        Animated.timing(offset, { toValue: 0, duration: 150, useNativeDriver: true }).start();
      },
      onPanResponderTerminate: () => offset.setValue(0),
    }),
  );
  /* eslint-enable react-hooks/refs */
  return { offset, drag: responder.panHandlers };
}
