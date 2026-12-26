import { Platform, Switch, View } from 'react-native';

import { useLocale } from '@/i18n';
import { spacing, touch, useColors } from '@/theme';

import { AppText } from './app-text';
import { Touch } from './touch';

const android = Platform.OS === 'android';

/** On or off. The whole row is the switch, for a finger and for a screen reader. */
export function SwitchRow({ title, detail, value, disabled = false, onChange }: { title: string; detail?: string; value: boolean; disabled?: boolean; onChange: (value: boolean) => void }) {
  const colors = useColors();
  const { list } = useLocale();
  return (
    <Touch
      accessibilityRole="switch" accessibilityState={{ checked: value, disabled }} disabled={disabled} accessibilityLabel={list([title, detail])}
      onPress={() => onChange(!value)}
      style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: touch, paddingHorizontal: spacing.lg, paddingVertical: spacing.md }}
      pressed={{ backgroundColor: colors.sunken }}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <AppText variant="bodyStrong">{title}</AppText>
        {detail && <AppText variant="label" tone="muted">{detail}</AppText>}
      </View>
      <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ opacity: disabled ? 0.5 : 1 }}>
        <Switch
          accessible={false} value={value} disabled={disabled}
          {...(android
            // Its knob is wider than its track, so it needs a colour that shows on the row as well.
            ? { trackColor: { true: colors.accentSoft, false: colors.sunken }, thumbColor: value ? colors.accent : colors.control }
            : { trackColor: { true: colors.accent, false: colors.control }, ios_backgroundColor: colors.control, thumbColor: colors.surface })}
        />
      </View>
    </Touch>
  );
}
