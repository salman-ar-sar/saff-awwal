import { Canvas, Fill, ImageShader, Shader, useImage, type SkImage, type SkRuntimeEffect } from '@shopify/react-native-skia';
import { useCallback, useEffect, useState } from 'react';
import { AccessibilityInfo, PixelRatio, Pressable, StyleSheet, View } from 'react-native';
import Animated, { Easing, ReduceMotion, useAnimatedStyle, useDerivedValue, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { useReduceMotion } from '@/hooks/use-reduce-motion';

import { makeEffect } from './shader';
import { holdUntil, LEAD, placeArt, TIMELINE } from './timeline';

/** Longer than this to get ready and the app opens without it. */
const GIVE_UP_MS = 1500;

export interface OpeningProps {
  /** The app underneath can be shown. The last picture stays until then. */
  appReady: boolean;
  /** Drawn exactly over the splash screen, which can now go. */
  onShown: () => void;
  onDone: () => void;
}

/**
 * The launch mark fills its front row, and the Imam's words are written: "Complete the first row, then the next".
 * It lies over the app while the app gets ready. A tap skips it. Screen readers go straight to the app.
 */
export function Opening({ appReady, onShown, onDone }: OpeningProps) {
  const reduced = useReduceMotion();
  const reader = useScreenReader();
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const [effect] = useState(makeEffect);
  const image = useImage(require('../../assets/opening.png'), onDone);
  const ready = reduced !== null && reader === false && size !== null && image !== null;

  useEffect(() => {
    if (reader || !effect) return onDone();
    if (ready) return;
    const timer = setTimeout(onDone, GIVE_UP_MS);
    return () => clearTimeout(timer);
  }, [reader, effect, ready, onDone]);

  return (
    <View
      // Clear once the picture is up, so the app shows through as it fades.
      style={[StyleSheet.absoluteFill, !ready && styles.carpet]}
      onLayout={({ nativeEvent: { layout } }) => setSize((old) => old ?? { width: layout.width, height: layout.height })}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {ready && effect && <Playing {...{ size, image, effect, still: reduced, appReady, onShown, onDone }} />}
    </View>
  );
}

function Playing({ size, image, effect, still, appReady, onShown, onDone }: OpeningProps & {
  size: { width: number; height: number }; image: SkImage; effect: SkRuntimeEffect; still: boolean;
}) {
  const ms = useSharedValue(0);
  const shown = useSharedValue(1);
  const [written, setWritten] = useState(false);
  const [skipped, setSkipped] = useState(false);

  useEffect(() => {
    const play = () => {
      const until = holdUntil(still);
      // The shader keeps to Reduce Motion itself, so this clock has to run either way.
      ms.set(withTiming(until, { duration: until, easing: Easing.linear, reduceMotion: ReduceMotion.Never }, (finished) => {
        if (finished) scheduleOnRN(setWritten, true);
      }));
    };
    // Two frames, so the mark is on the glass before the splash screen under it goes.
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        onShown();
        const from = Date.now();
        let frames = 0;
        const lead = () => {
          frames += 1;
          if (frames < LEAD.frames || Date.now() - from < LEAD.ms) frame = requestAnimationFrame(lead);
          else play();
        };
        frame = requestAnimationFrame(lead);
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [ms, still, onShown]);

  const leave = useCallback((duration: number) => {
    shown.set(withTiming(0, { duration, easing: Easing.bezier(0.23, 1, 0.32, 1), reduceMotion: ReduceMotion.Never }, () => scheduleOnRN(onDone)));
  }, [shown, onDone]);
  useEffect(() => {
    if (appReady && (written || skipped)) leave(skipped ? TIMELINE.skipFor : TIMELINE.fadeFor);
  }, [written, skipped, appReady, leave]);

  const { scale, x, y } = placeArt(size.width, size.height);
  // Worked out here, because the frame-by-frame code runs where React Native's own modules do not exist.
  const fixed = { size: [size.width, size.height], origin: [x, y], scale, density: PixelRatio.get(), still: still ? 1 : 0 };
  const uniforms = useDerivedValue(() => ({ ...fixed, ms: ms.get() }));
  const style = useAnimatedStyle(() => ({ opacity: shown.get() }));
  return (
    <Animated.View style={[StyleSheet.absoluteFill, styles.carpet, style]}>
      {/* sRGB, as the splash screen and the app are: an iPhone's own wide colour would make the carpet jump. */}
      <Canvas style={StyleSheet.absoluteFill} opaque={false} colorSpace="srgb">
        <Fill>
          <Shader source={effect} uniforms={uniforms}>
            <ImageShader image={image} fit="none" tx="clamp" ty="clamp" sampling={LINEAR} />
          </Shader>
        </Fill>
      </Canvas>
      <Pressable testID="skip-opening" style={StyleSheet.absoluteFill} onPress={() => setSkipped(true)} />
    </Animated.View>
  );
}

const LINEAR = { filter: 1, mipmap: 0 } as const;

/** null until the phone has answered. */
function useScreenReader(): boolean | null {
  const [on, setOn] = useState<boolean | null>(null);
  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isScreenReaderEnabled().then((v) => mounted && setOn(v), () => mounted && setOn(true));
    return () => { mounted = false; };
  }, []);
  return on;
}

// The splash screen's own colour, so nothing shows between the two.
const styles = StyleSheet.create({ carpet: { backgroundColor: '#4E1423' } });
