import { View } from 'react-native';

import { useLocale } from '@/i18n';
import { spacing, useColors } from '@/theme';

import { AppText } from './app-text';
import { Card } from './card';
import { Touch } from './touch';

export interface Choice<T extends string> {
  value: T;
  label: string;
  detail?: string | null;
}

/** One choice from a short list. */
export function ChoiceList<T extends string>({ label, choices, value, onChange }: {
  label: string;
  choices: readonly Choice<T>[];
  value: T | null;
  onChange: (value: T) => void;
}) {
  const colors = useColors();
  const { list } = useLocale();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label}>
      <Card divided>
        {choices.map((choice) => {
          const checked = choice.value === value;
          return (
            <Touch
              key={choice.value}
              accessibilityRole="radio"
              accessibilityState={{ checked }}
              accessibilityLabel={list([choice.label, choice.detail])}
              onPress={() => onChange(choice.value)}
              frame={{ backgroundColor: checked ? colors.accentSoft : undefined }}
              style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 56, paddingHorizontal: spacing.lg, paddingVertical: spacing.md }}
              pressed={{ backgroundColor: colors.sunken }}
            >
              <View
                style={{
                  width: 22, height: 22, borderRadius: 11, borderWidth: checked ? 7 : 2,
                  borderColor: checked ? colors.accent : colors.control,
                }}
              />
              <View style={{ flex: 1 }}>
                <AppText variant={checked ? 'bodyStrong' : 'body'}>{choice.label}</AppText>
                {choice.detail ? <AppText variant="label" tone="muted">{choice.detail}</AppText> : null}
              </View>
            </Touch>
          );
        })}
      </Card>
    </View>
  );
}
