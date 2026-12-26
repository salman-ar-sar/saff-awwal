import { View } from 'react-native';

import { continuous, radius, spacing, useColors } from '@/theme';

import { AppText } from './app-text';

/** A small word beside something. An estimate is always the word, the cool colour and a dashed line together. */
export function Badge({ label, tone = 'accent' }: { label: string; tone?: 'accent' | 'muted' | 'estimate' | 'onCarpetEstimate' }) {
  const colors = useColors();
  const estimate = tone === 'estimate' || tone === 'onCarpetEstimate';
  return (
    <View
      style={[
        { borderRadius: 7, paddingHorizontal: 9, paddingVertical: 3, alignSelf: 'center' },
        estimate
          ? { borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors[tone] }
          : { borderRadius: radius.full, paddingHorizontal: spacing.md, backgroundColor: tone === 'accent' ? colors.accentSoft : colors.sunken },
        continuous,
      ]}
    >
      <AppText variant="caption" tone={tone} style={{ fontWeight: '600' }}>{label}</AppText>
    </View>
  );
}
