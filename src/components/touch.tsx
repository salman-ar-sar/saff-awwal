import type { ReactNode, Ref } from 'react';
import { Platform, Pressable, StyleSheet, View, type PressableInstance, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';

import { useColors, type Palette } from '@/theme';

const android = Platform.OS === 'android';

interface TouchProps extends Omit<PressableProps, 'style' | 'children' | 'ref'> {
  /** Its size and place, corners, outline and fill. */
  frame?: StyleProp<ViewStyle>;
  /** How its contents are laid out. */
  style?: StyleProp<ViewStyle>;
  /** How iOS shows a press. */
  pressed?: StyleProp<ViewStyle>;
  /** The colour of the words on it, which on Android is also the colour of the ripple. */
  ink?: keyof Palette;
  children?: ReactNode;
  ref?: Ref<PressableInstance>;
}

/**
 * Anything pressed. iOS dims or fills it; Android sends out a ripple, which is cut to the shape by a view around it
 * because a ripple does not follow its own view's corners.
 */
export function Touch({ frame, style, pressed: look, ink = 'text', children, ...press }: TouchProps) {
  const colors = useColors();
  if (!android) return <Pressable {...press} style={({ pressed }) => [frame, style, pressed && look]}>{children}</Pressable>;
  // It fills a frame that has a size of its own. In one that takes its size from the contents, React Native's legacy
  // layout rules (StretchFlexBasis) would let it grow as tall as the whole page. A least height is not a size: the
  // contents decide once the words wrap, so it is passed on instead.
  const { height, minHeight, flex, flexGrow } = StyleSheet.flatten(frame) ?? {};
  const fills = [height, flex, flexGrow].some((size) => size !== undefined);
  return (
    <View style={[frame, { overflow: 'hidden' }, !fills && { justifyContent: 'center' }]}>
      <Pressable {...press} android_ripple={{ color: `${colors[ink]}1F` }} style={[fills ? { flexGrow: 1 } : { minHeight }, style]}>{children}</Pressable>
    </View>
  );
}
