import { Image, type ColorValue } from 'react-native';

import { useColors } from '@/theme';

export const ICONS = {
  add: require('../../assets/icons/add.png'),
  backspace: require('../../assets/icons/backspace.png'),
  bin: require('../../assets/icons/bin.png'),
  camera: require('../../assets/icons/camera.png'),
  check: require('../../assets/icons/check.png'),
  close: require('../../assets/icons/close.png'),
  copy: require('../../assets/icons/copy.png'),
  dates: require('../../assets/icons/dates.png'),
  edit: require('../../assets/icons/edit.png'),
  locate: require('../../assets/icons/locate.png'),
  more: require('../../assets/icons/more.png'),
  paste: require('../../assets/icons/paste.png'),
  pin: require('../../assets/icons/pin.png'),
  search: require('../../assets/icons/search.png'),
  settings: require('../../assets/icons/settings.png'),
  today: require('../../assets/icons/today.png'),
  warn: require('../../assets/icons/warn.png'),
} as const;
export type IconName = keyof typeof ICONS;

/** Decorative: whatever it sits in carries the words. Drawn by scripts/build-icons.mjs. */
export function Icon({ name, size = 22, color }: { name: IconName; size?: number; color?: ColorValue }) {
  const colors = useColors();
  return (
    <Image
      source={ICONS[name]}
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no"
      fadeDuration={0}
      style={{ width: size, height: size, tintColor: color ?? colors.text }}
    />
  );
}
