import type { ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';

import { useColors } from '@/theme';

/** The masjid's carpet, with the warmth of the light near its lower edge. Always runs edge to edge. */
export function Carpet({ children, style }: { children?: ReactNode; style?: StyleProp<ViewStyle> }) {
  const colors = useColors();
  return (
    <View
      style={[
        {
          // The plain colour shows only if a gradient cannot be drawn.
          backgroundColor: colors.carpetBottom,
          backgroundImage: `radial-gradient(90% 46% at 50% 86%, ${colors.glow}, transparent 70%), linear-gradient(${colors.carpetTop}, ${colors.carpetBottom})`,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}
