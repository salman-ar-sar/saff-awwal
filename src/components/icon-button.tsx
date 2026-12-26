import { Platform, Pressable, View } from 'react-native';

import { radius, touch, useColors } from '@/theme';

import { Chevron } from './chevron';
import { Icon, type IconName } from './icon';
import { Touch } from './touch';

interface IconButtonProps {
  /** A step back or forward, or one of the drawn icons. */
  icon: IconName | 'back' | 'forward';
  /** An icon on its own says nothing to a screen reader. */
  label: string;
  hint?: string;
  onPress: () => void;
  disabled?: boolean;
  /**
   * plain: no shape until pressed. raised: a circle on the page. onCarpet: no shape there.
   * header: in a navigation bar, where iOS draws the circle itself.
   */
  look?: 'plain' | 'raised' | 'onCarpet' | 'header';
}

export function IconButton({ icon, label, hint, onPress, disabled = false, look = 'plain' }: IconButtonProps) {
  const colors = useColors();
  const circle = {
    plain: null,
    raised: { backgroundColor: colors.surface, borderWidth: 1.5, borderColor: colors.control },
    onCarpet: null,
    header: null,
  }[look];
  const ink = look === 'onCarpet' ? colors.onCarpet : look === 'raised' || look === 'header' ? colors.text : colors.textMuted;
  const drawing = icon === 'back' || icon === 'forward' ? <Chevron direction={icon} color={ink} /> : <Icon name={icon} size={icon === 'add' ? 22 : 20} color={ink} />;
  if (Platform.OS === 'android') {
    return (
      <Touch
        accessibilityRole="button" accessibilityLabel={label} accessibilityHint={hint} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} ink={look === 'onCarpet' ? 'onCarpet' : 'text'}
        frame={[{ width: touch, height: touch, borderRadius: radius.full, opacity: disabled ? 0.5 : 1 }, circle]} style={{ alignItems: 'center', justifyContent: 'center' }}
      >
        {drawing}
      </Touch>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={{ width: touch, height: touch, alignItems: 'center', justifyContent: 'center' }}
    >
      {({ pressed }) => (
        <View
          style={[
            { width: 44, height: 44, borderRadius: radius.full, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.5 : pressed && circle ? 0.7 : 1 },
            circle,
            pressed && !circle && { backgroundColor: look === 'onCarpet' ? colors.glass : colors.sunken },
          ]}
        >
          {drawing}
        </View>
      )}
    </Pressable>
  );
}
