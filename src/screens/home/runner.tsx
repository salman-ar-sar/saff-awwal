import { View } from 'react-native';

import type { DayScale, HourBlock } from '@/core/day-line';
import { isGuess } from '@/core/next';
import type { WallMinutes } from '@/core/types';
import { useLocale } from '@/i18n';
import { useColors } from '@/theme';

import { AppText } from '@/components/app-text';

import type { Row } from './rows';

const LIGHT = 6;
const BAR = 14;
/** From the page's edge to the far side of the bars. */
const BAR_EDGE = 20;
const GLOW = 64;
const hidden = { accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants', pointerEvents: 'none' } as const;

/**
 * The carpet turned upright: an hour to a block, a bar from each Adhan to its Iqama, and a line of light at the present
 * minute. Hidden from screen readers, which read the same times from the rows beside it. Its top is the first row's Adhan.
 */
export function Runner({ rows, scale, blocks, now, width, top }: {
  rows: readonly Row[]; scale: DayScale; blocks: readonly HourBlock[]; now: WallMinutes; width: number; top: number;
}) {
  const { clock } = useLocale();
  const colors = useColors();
  const light = scale.at(now);
  const above = blocks[0]?.top ?? 0;
  const glowTop = Math.max(above, light - GLOW);
  const bar = { position: 'absolute', end: BAR_EDGE - BAR, width: BAR } as const;
  return (
    <View {...hidden} testID="runner" style={{ position: 'absolute', start: 0, top, width }}>
      {blocks.map(({ top: y, height, hour }, i) => {
        const room = height > 19 && !(light > y - LIGHT && light < y + 20);
        const fades = i === 0 ? `linear-gradient(transparent, ${colors.unlit} 70%)` : i === blocks.length - 1 ? `linear-gradient(${colors.unlit}, transparent)` : null;
        return (
          <View
            key={hour ?? 'before'}
            style={[
              { position: 'absolute', start: 0, end: 0, top: y + 1, height: Math.max(0, height - 2), borderRadius: 2 },
              fades ? { backgroundImage: fades } : { backgroundColor: colors.unlit },
            ]}
          >
            {hour !== null && hour % 3 === 0 && room && (
              <AppText
                variant="caption" tone="onCarpetSoft" allowFontScaling={false}
                style={{ position: 'absolute', start: 0, end: BAR_EDGE, top: 1, textAlign: 'center', fontWeight: '600' }}
              >
                {clock === '24h' ? hour % 24 : hour % 12 || 12}
              </AppText>
            )}
          </View>
        );
      })}

      <View style={[bar, { top: glowTop, height: Math.max(0, light - glowTop), backgroundImage: `linear-gradient(transparent, ${colors.fall})` }]} />

      {rows.map(({ field, at, iqama, iqamaTime, estimated }, i) => {
        if (iqama === undefined) return null;
        const y = scale.rows[i]!;
        const height = Math.max(8, scale.at(iqama) - y);
        return (
          <View key={field}>
            <View
              style={[
                bar, { top: y, height, borderRadius: 3 },
                estimated || isGuess(iqamaTime)
                  ? { borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.onCarpetEstimate, backgroundColor: colors.estimateWindow }
                  : { backgroundColor: colors.window },
              ]}
            />
            {now > at && now < iqama && (
              <View style={[bar, { top: y, height: Math.min(height, Math.max(4, light - y)), borderRadius: 3, backgroundImage: `linear-gradient(${colors.lightTop}, ${colors.lightBottom})` }]} />
            )}
          </View>
        );
      })}

      <View
        testID="light"
        style={{
          position: 'absolute', start: 0, end: 0, top: light - LIGHT / 2, height: LIGHT, backgroundColor: colors.lightTop,
          backgroundImage: `linear-gradient(90deg, ${colors.lightBottom}, ${colors.lightTop} 22%, ${colors.lightTop} 78%, ${colors.lightBottom})`,
          boxShadow: `0 0 16px ${colors.spill}, 0 0 30px ${colors.spill}`,
        }}
      />
    </View>
  );
}
