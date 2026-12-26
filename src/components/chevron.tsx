import { View, type ColorValue } from 'react-native';

import { useLocale } from '@/i18n';
import { useColors } from '@/theme';

/** Drawn, not a font glyph, so it mirrors with the layout. Decorative: the row it sits in is the button. */
export function Chevron({ direction = 'forward', color }: { direction?: 'forward' | 'back' | 'down' | 'up'; color?: ColorValue }) {
  const colors = useColors();
  const { rtl } = useLocale();
  const angle = direction === 'down' ? 135 : direction === 'up' ? -45 : (direction === 'forward') !== rtl ? 45 : -135;
  return (
    <View
      // Physical edges on purpose, the one exception to start and end: the rotation already accounts for direction,
      // and its own ltr stops the platform swapping them back.
      style={{
        direction: 'ltr', width: 9, height: 9, borderTopWidth: 2, borderRightWidth: 2,
        borderTopColor: color ?? colors.textMuted, borderRightColor: color ?? colors.textMuted,
        transform: [{ rotate: `${angle}deg` }],
      }}
    />
  );
}
