import { View } from 'react-native';

import { continuous, radius, spacing, useColors } from '@/theme';

import { AppText } from './app-text';
import { Icon, type IconName } from './icon';
import { useStackedTimes } from './times-table';
import { Touch } from './touch';

export interface ActionTile { icon: IconName; label: string; onPress: () => void }

/** Two or three ways to do the same job, joined like places in a row. At large text sizes they stand one above the other. */
export function ActionTiles({ tiles, disabled = false }: { tiles: readonly ActionTile[]; disabled?: boolean }) {
  const colors = useColors();
  const stacked = useStackedTimes();
  return (
    <View style={{ flexDirection: stacked ? 'column' : 'row', gap: spacing.joint, opacity: disabled ? 0.5 : 1 }}>
      {tiles.map(({ icon, label, onPress }, i) => {
        const first = i === 0 ? radius.lg : spacing.joint;
        const last = i === tiles.length - 1 ? radius.lg : spacing.joint;
        return (
          <Touch
            key={label} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} ink="accent"
            frame={[
              {
                flex: stacked ? undefined : 1, minHeight: 72, borderWidth: 1.5, borderColor: colors.control,
                borderTopStartRadius: first, borderBottomEndRadius: last,
                borderTopEndRadius: stacked ? first : last, borderBottomStartRadius: stacked ? last : first,
              },
              continuous,
            ]}
            style={{
              flexDirection: stacked ? 'row' : 'column', alignItems: 'center', justifyContent: stacked ? 'flex-start' : 'center',
              gap: stacked ? spacing.md : 6, paddingHorizontal: stacked ? spacing.lg : spacing.xs, paddingVertical: spacing.sm,
            }}
            pressed={{ backgroundColor: colors.sunken }}
          >
            <Icon name={icon} size={24} color={colors.accent} />
            <AppText variant="section" accessibilityRole="none" tone="accent" numberOfLines={stacked ? undefined : 2} style={{ textAlign: stacked ? undefined : 'center', flexShrink: 1 }}>{label}</AppText>
          </Touch>
        );
      })}
    </View>
  );
}
