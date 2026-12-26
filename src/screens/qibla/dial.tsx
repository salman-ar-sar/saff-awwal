import { useRef, useState, type ReactNode } from 'react';
import { useWindowDimensions, View, type GestureResponderEvent } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';

import { AppText } from '@/components/app-text';
import { Beam, Places } from '@/components/saff-row';
import { normalizeDegrees, signedTurn } from '@/core/qibla';
import { useLocale } from '@/i18n';
import { maxWidth, spacing, useColors } from '@/theme';

import { ROW } from './compass';

const RING = 28; // for the letters
const MARK = 14;
const BACK_ROWS = [0.66, 0.4, 0.2, 0.09];
const fill = { position: 'absolute', top: 0, bottom: 0, start: 0, end: 0 } as const;
const hidden = { accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' } as const;

/**
 * The carpet seen from above, on a compass. Its front row lies across the direction of the Qibla, so when the phone
 * faces it the row is level, ahead, and lit from end to end. A compass is the same in every language: nothing mirrors.
 */
export function Dial({ turn, bearing, lit, animate, level, children }: {
  /** Degrees the dial is turned clockwise: where north is, seen from the top of the phone. */
  turn: SharedValue<number>;
  bearing: number;
  lit: number;
  animate: boolean;
  /** The phone's own direction, marked above the dial. Off when the phone does not know it. */
  level: boolean;
  /** Laid over the dial and never turned: what catches a finger. */
  children?: ReactNode;
}) {
  const colors = useColors();
  const { t } = useLocale();
  const { width } = useWindowDimensions();
  const size = Math.min(320, Math.min(width, maxWidth) - 2 * spacing.edge - 2 * spacing.lg);
  const disc = size - 2 * RING;
  const row = disc / 6.4;
  const turned = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value}deg` }] }));
  return (
    <View style={{ direction: 'ltr', alignSelf: 'center', width: size, paddingTop: MARK + spacing.xs }}>
      {level && <View {...hidden} style={{ position: 'absolute', top: 0, alignSelf: 'center', width: 5, height: MARK, borderRadius: 2.5, backgroundColor: colors.lightTop }} />}
      <View style={{ width: size, height: size }}>
        <Animated.View {...hidden} testID="dial" pointerEvents="none" style={[{ width: size, height: size }, turned]}>
          {(['north', 'east', 'south', 'west'] as const).map((point, i) => (
            <View key={point} style={[fill, { alignItems: 'center', transform: [{ rotate: `${i * 90}deg` }] }]}>
              {/* The ring cannot grow, so neither do its letters. The words beside the dial do. */}
              <AppText variant="section" accessibilityRole="none" tone={i === 0 ? 'onCarpet' : 'onCarpetSoft'} maxFontSizeMultiplier={1.2} style={{ lineHeight: RING - 2 }}>
                {t(`qibla.letter.${point}`)}
              </AppText>
            </View>
          ))}
          <View
            style={{
              position: 'absolute', top: RING, start: RING, width: disc, height: disc, borderRadius: disc / 2, overflow: 'hidden',
              backgroundColor: colors.dockShade, transform: [{ rotate: `${bearing}deg` }], gap: 2, paddingTop: disc * 0.16,
            }}
          >
            <View>
              <Places count={ROW} lit={lit} height={row} animate={animate} />
              <View style={{ position: 'absolute', top: -3, start: `${((ROW - lit) / 2 / ROW) * 100}%`, width: `${(lit / ROW) * 100}%` }}>
                <Beam thickness={6} full={lit === ROW} />
              </View>
            </View>
            {BACK_ROWS.map((opacity) => <View key={opacity} style={{ opacity }}><Places count={ROW} height={row} /></View>)}
          </View>
        </Animated.View>
        {children}
      </View>
    </View>
  );
}

const STEP = 10;

/** The same dial, turned by a finger or by a screen reader's adjust gesture. */
export function HandDial({ turn, bearing }: { turn: SharedValue<number>; bearing: number }) {
  const { t } = useLocale();
  const northNow = () => Math.round(normalizeDegrees(turn.get())) % 360;
  const [north, setNorth] = useState(northNow); // for the screen reader, told when the dial comes to rest
  const [size, setSize] = useState(0);
  const last = useRef(0);
  const angleOf = ({ nativeEvent: { locationX, locationY } }: GestureResponderEvent) =>
    (Math.atan2(locationY - size / 2, locationX - size / 2) * 180) / Math.PI;
  const settle = () => setNorth(northNow());
  return (
    <Dial turn={turn} bearing={bearing} lit={ROW} animate={false} level={false}>
      <View
        testID="hand-dial"
        style={fill}
        onLayout={(e) => setSize(e.nativeEvent.layout.width)}
        accessible accessibilityRole="adjustable" accessibilityLabel={t('qibla.dial')}
        accessibilityValue={{ text: t('qibla.dial.value', { degrees: north }) }} accessibilityHint={t('qibla.dial.hint')}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={({ nativeEvent }) => {
          turn.set(turn.get() + (nativeEvent.actionName === 'increment' ? STEP : -STEP));
          settle();
        }}
        onStartShouldSetResponder={() => true}
        // The page must not scroll away under a finger turning the dial.
        onResponderTerminationRequest={() => false}
        onResponderGrant={(e) => {
          last.current = angleOf(e);
        }}
        onResponderMove={(e) => {
          const now = angleOf(e);
          turn.set(turn.get() + signedTurn(last.current, now));
          last.current = now;
        }}
        onResponderRelease={settle}
        onResponderTerminate={settle}
      />
    </Dial>
  );
}
