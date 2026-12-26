import { Text, type TextProps } from 'react-native';

import { useLocale } from '@/i18n';
import { arabicLeading, type, useColors, type Palette, type TextVariant } from '@/theme';

type Tone =
  | 'default' | 'muted' | 'accent' | 'onAccent' | 'danger' | 'warning' | 'estimate'
  | 'onCarpet' | 'onCarpetSoft' | 'onCarpetEstimate' | 'onLight';
const toneColor: Record<Tone, keyof Palette> = {
  default: 'text', muted: 'textMuted', accent: 'accent', onAccent: 'onAccent',
  danger: 'danger', warning: 'warning', estimate: 'estimate',
  onCarpet: 'onCarpet', onCarpetSoft: 'onCarpetSoft', onCarpetEstimate: 'onCarpetEstimate', onLight: 'onLight',
};
const HEADINGS: readonly TextVariant[] = ['hero', 'title', 'heading', 'section'];
/** Digits only, so the same height in every language. */
const FIGURES: readonly TextVariant[] = ['clock', 'clockShort', 'padTime', 'key', 'field', 'time', 'timeStrong'];

export interface AppTextProps extends TextProps {
  variant?: TextVariant;
  tone?: Tone;
  /** Set when the words are Arabic whatever language the app is in, such as a masjid's Arabic name. */
  arabic?: boolean;
}

/** The only place text styles are applied. Headings announce themselves as headings. */
export function AppText({ variant = 'body', tone = 'default', arabic, style, ...props }: AppTextProps) {
  const colors = useColors();
  const { language } = useLocale();
  const base = type[variant];
  const tall = !FIGURES.includes(variant) && (arabic ?? language === 'ar');
  return (
    <Text
      accessibilityRole={HEADINGS.includes(variant) ? 'header' : undefined}
      {...props}
      style={[
        base,
        { color: colors[toneColor[tone]] },
        // Arabic letters join, so tightening them breaks words apart.
        tall && { lineHeight: Math.round(base.lineHeight * arabicLeading), letterSpacing: 0 },
        arabic && { writingDirection: 'rtl' },
        style,
      ]}
    />
  );
}
