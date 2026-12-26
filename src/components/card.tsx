import { Children, type ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';

import { continuous, radius, spacing, useColors } from '@/theme';

/** A plain surface. With `divided`, children are tiles sitting close together like places in a row. */
export function Card({ children, divided = false, style }: { children: ReactNode; divided?: boolean; style?: StyleProp<ViewStyle> }) {
  const colors = useColors();
  if (!divided) {
    return (
      <View style={[{ backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.lg, gap: spacing.sm }, continuous, style]}>
        {children}
      </View>
    );
  }
  return (
    // Clipping rounds only the outer corners, however many tiles there are.
    <View style={[{ borderRadius: radius.lg, overflow: 'hidden', gap: spacing.joint }, continuous, style]}>
      {Children.toArray(children).map((row, i) => <View key={i} style={{ backgroundColor: colors.surface }}>{row}</View>)}
    </View>
  );
}
