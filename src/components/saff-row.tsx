import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, View, type ColorValue } from 'react-native';

import { useReduceMotion } from '@/hooks/use-reduce-motion';
import { useColors } from '@/theme';

export const PLACES = 21;

/**
 * How many of the front row's places are lit, `elapsed` of the way from the Adhan to the Iqama. Always odd, because
 * the row fills from the middle, so Arabic needs no mirroring.
 */
export function litPlaces(elapsed: number, gap: number): number {
  if (!(gap > 0) || elapsed < 0) return 0;
  return Math.min(PLACES, Math.max(1, 2 * Math.ceil((11 * elapsed) / gap) - 1));
}

const hidden = { accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants', pointerEvents: 'none' } as const;
const lightFall = (from: ColorValue, to: ColorValue) => `linear-gradient(${String(from)}, ${String(to)})`;

/** A place with light on it. Each new one fades in; ones already lit when the row appears do not. */
function Lit({ animate }: { animate: boolean }) {
  const colors = useColors();
  const [opacity] = useState(() => new Animated.Value(animate ? 0 : 1));
  useEffect(() => {
    Animated.timing(opacity, { toValue: 1, duration: animate ? 300 : 0, useNativeDriver: true }).start();
  }, [animate, opacity]);
  return <Animated.View style={{ flex: 1, opacity, backgroundImage: lightFall(colors.fall, colors.fade) }} />;
}

/** One row of places. Without `lit` it is a row further back. */
export function Places({ count, lit = 0, height, animate = false }: { count: number; lit?: number; height: number; animate?: boolean }) {
  const colors = useColors();
  const first = (count - lit) / 2;
  return (
    <View style={{ flexDirection: 'row', direction: 'ltr', gap: 2, height }}>
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={{ flex: 1, borderRadius: 2, overflow: 'hidden', backgroundColor: colors.unlit }}>
          {i >= first && i < count - first && <Lit animate={animate} />}
        </View>
      ))}
    </View>
  );
}

export function Beam({ thickness, full }: { thickness: number; full: boolean }) {
  const colors = useColors();
  return (
    <View
      style={{
        height: thickness, borderRadius: full ? 0 : thickness / 2, backgroundColor: colors.lightTop,
        backgroundImage: `linear-gradient(90deg, ${colors.lightBottom}, ${colors.lightTop} 22%, ${colors.lightTop} 78%, ${colors.lightBottom})`,
        boxShadow: `0 0 16px ${colors.spill}, 0 6px 30px ${colors.spill}`,
      }}
    />
  );
}

/** The front row and the edge of the row behind it, or the front row alone on a short screen. Hidden from screen readers: the words above say it exactly. */
export function SaffRow({ lit, short = false }: { lit: number; short?: boolean }) {
  const reduced = useReduceMotion();
  // The places lit when the screen opens are simply there. Only what is added while it is open fades in.
  const settled = useRef(false);
  useEffect(() => {
    settled.current = true;
  }, []);
  return (
    <View {...hidden} testID="saff-row" style={{ paddingTop: 26, gap: 2 }}>
      <View>
        {/* eslint-disable-next-line react-hooks/refs -- read once by each place as it appears, never to draw */}
        <Places count={PLACES} lit={lit} height={short ? 32 : 40} animate={settled.current && reduced === false} />
        {lit > 0 && (
          <View style={{ position: 'absolute', direction: 'ltr', top: -3, start: `${((PLACES - lit) / 2 / PLACES) * 100}%`, width: `${(lit / PLACES) * 100}%` }}>
            <Beam thickness={6} full={lit === PLACES} />
          </View>
        )}
      </View>
      {!short && <View style={{ height: 24, overflow: 'hidden', opacity: 0.55 }}><Places count={PLACES} height={40} /></View>}
    </View>
  );
}

const WIDE = 9;
/** Welcome: the row fills once from the middle, then rests. With Reduce Motion it is already full. */
export function WelcomeSaff() {
  const colors = useColors();
  const reduced = useReduceMotion();
  const [progress] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (reduced === null) return;
    if (reduced) return progress.setValue(1);
    const fill = Animated.timing(progress, { toValue: 1, duration: 900, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    fill.start();
    return () => fill.stop();
  }, [reduced, progress]);
  return (
    <View {...hidden} style={{ gap: 2 }}>
      <View>
        <View style={{ flexDirection: 'row', gap: 2, height: 84 }}>
          {Array.from({ length: WIDE }, (_, i) => {
            const reached = Math.abs(i - (WIDE - 1) / 2) / ((WIDE + 1) / 2); // 0 in the middle, 0.8 at the ends
            const opacity = progress.interpolate({ inputRange: [reached, reached + 0.2], outputRange: [0, 1], extrapolate: 'clamp' });
            return (
              <View key={i} style={{ flex: 1, borderRadius: 2, overflow: 'hidden', backgroundColor: colors.unlit }}>
                <Animated.View style={{ flex: 1, opacity, backgroundImage: lightFall(colors.fall, colors.fade) }} />
              </View>
            );
          })}
        </View>
        <Animated.View style={{ position: 'absolute', top: -4.5, start: 0, end: 0, transform: [{ scaleX: progress }] }}>
          <Beam thickness={9} full />
        </Animated.View>
      </View>
      {[1, 0.66, 0.4, 0.2, 0.09].map((opacity) => <View key={opacity} style={{ opacity }}><Places count={WIDE} height={84} /></View>)}
    </View>
  );
}

/** A thin line of light, for the masjid in use. */
export function LightLine() {
  const colors = useColors();
  return (
    <View
      {...hidden}
      style={{ height: 5, backgroundColor: colors.lightTop, backgroundImage: `linear-gradient(90deg, ${colors.lightBottom}, ${colors.lightTop}, ${colors.lightBottom})` }}
    />
  );
}
