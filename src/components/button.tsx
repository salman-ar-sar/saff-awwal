import { ActivityIndicator, type StyleProp, type ViewStyle } from 'react-native';

import { actionHeight, radius, spacing, touch, useColors, type Palette } from '@/theme';

import { AppText, type AppTextProps } from './app-text';
import { Icon, type IconName } from './icon';
import { Touch } from './touch';

interface ButtonProps {
  title: string;
  onPress: () => void;
  /**
   * primary: one per screen. secondary: an outline, for every other action. danger: the same in red, always with the bin.
   * quiet: bare words, only for the answer that changes nothing beside a button with a shape.
   * light and glass belong on the carpet. Red is never a fill: it is too close to the carpet.
   */
  variant?: 'primary' | 'secondary' | 'quiet' | 'danger' | 'light' | 'glass';
  /** Before the words, which still have to say it all. */
  icon?: IconName;
  /** Shorter, for a button inside a row. */
  compact?: boolean;
  /** Less room at the sides, where long words share a line with another button. */
  tight?: boolean;
  /** Keeps the words from outgrowing a place that cannot scroll, such as the number pad. */
  maxScale?: number;
  loading?: boolean;
  disabled?: boolean;
  /** Only when the title alone is unclear out of context, such as "Edit" in a list. */
  accessibilityLabel?: string;
  accessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
}

const LINE = 1.5;

/** A full capsule, for anything pressed to act. */
export function Button({ title, onPress, variant = 'primary', icon, compact = false, tight = false, maxScale, loading = false, disabled = false, style, ...a11y }: ButtonProps) {
  const colors = useColors();
  const quiet = variant === 'quiet';
  const look: { box: ViewStyle; tone: AppTextProps['tone']; ink: keyof Palette } = ({
    primary: { box: { backgroundColor: colors.accent }, tone: 'onAccent', ink: 'onAccent' },
    secondary: { box: { borderWidth: LINE, borderColor: colors.control }, tone: 'accent', ink: 'accent' },
    quiet: { box: {}, tone: 'accent', ink: 'accent' },
    danger: { box: { borderWidth: LINE, borderColor: colors.danger }, tone: 'danger', ink: 'danger' },
    light: {
      box: { backgroundColor: colors.lightBottom, backgroundImage: `linear-gradient(${colors.lightTop}, ${colors.lightBottom})` },
      tone: 'onLight', ink: 'onLight',
    },
    glass: { box: { backgroundColor: colors.glass }, tone: 'onCarpet', ink: 'onCarpet' },
  } as const)[variant];
  const small = quiet || compact;
  const drawing = variant === 'danger' ? 'bin' : icon;
  const side = tight ? spacing.sm : quiet ? spacing.md : compact ? spacing.lg : spacing.edge;
  return (
    <Touch
      accessibilityRole="button"
      accessibilityLabel={title}
      {...a11y}
      accessibilityState={{ disabled: disabled || loading, busy: loading }}
      disabled={disabled || loading}
      onPress={onPress}
      ink={look.ink}
      frame={[{ minHeight: small ? touch : actionHeight, borderRadius: radius.full, opacity: disabled ? 0.5 : 1 }, look.box, style]}
      style={{
        // The outline takes its width from the padding.
        paddingHorizontal: side - (look.box.borderWidth === undefined ? 0 : LINE), paddingVertical: spacing.sm,
        flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm,
      }}
      pressed={quiet ? { backgroundColor: colors.sunken } : { opacity: 0.8 }}
    >
      {loading ? (
        <ActivityIndicator color={colors[look.ink]} />
      ) : (
        <>
          {drawing && <Icon name={drawing} size={20} color={colors[look.ink]} />}
          <AppText variant={small ? 'section' : 'bodyStrong'} accessibilityRole="none" tone={look.tone} maxFontSizeMultiplier={maxScale} style={{ textAlign: 'center', flexShrink: 1 }}>{title}</AppText>
        </>
      )}
    </Touch>
  );
}
