import { useState, type ReactNode } from 'react';
import { TextInput, View, type TextInputProps } from 'react-native';

import { useLocale } from '@/i18n';
import { continuous, radius, spacing, touch, type, useColors } from '@/theme';

import { AppText } from './app-text';
import { ErrorText } from './error-text';

interface TextFieldProps extends Omit<TextInputProps, 'style' | 'ref'> {
  label: string;
  optional?: boolean;
  hint?: string;
  error?: string | null;
  /** The red outline alone, where the reason is written elsewhere. */
  outlined?: boolean;
  /** Coordinates and codes read left to right in Arabic too. */
  ltr?: boolean;
  /** Arabic text reads right to left in English too. */
  arabic?: boolean;
  /** The main fields of a form: larger, and a tile in a group that rounds its own corners. */
  large?: boolean;
  /** Beside the text, such as a search icon. */
  end?: ReactNode;
}

/** A tile with its name above what is typed. The whole tile is outlined while it is being typed in. */
export function TextField({ label, optional = false, hint, error, outlined = false, ltr = false, arabic = false, large = false, end, onFocus, onBlur, ...input }: TextFieldProps) {
  const colors = useColors();
  const { t, rtl, list } = useLocale();
  const [focused, setFocused] = useState(false);
  const spoken = list([label, optional && t('common.optional'), error]);
  const direction = ltr ? 'ltr' : arabic || rtl ? 'rtl' : 'ltr';
  return (
    <View style={{ gap: spacing.xs }}>
      <View
        style={[
          {
            backgroundColor: colors.surface, borderRadius: large ? 0 : radius.md, paddingHorizontal: spacing.lg, paddingTop: 10,
            // Inside the edge, so nothing moves when it appears.
            boxShadow: error || outlined ? `inset 0 0 0 2px ${colors.danger}` : focused ? `inset 0 0 0 2.5px ${colors.accent}` : undefined,
          },
          continuous,
        ]}
      >
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.sm }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <AppText variant="caption" tone="muted">{label}</AppText>
          {optional && <AppText variant="caption" tone="muted">{`(${t('common.optional')})`}</AppText>}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <TextInput
            accessibilityLabel={spoken}
            accessibilityHint={hint}
            placeholderTextColor={colors.textMuted}
            selectionColor={colors.accent}
            {...input}
            onFocus={(e) => {
              setFocused(true);
              onFocus?.(e);
            }}
            onBlur={(e) => {
              setFocused(false);
              onBlur?.(e);
            }}
            style={{
              ...(large ? { ...type.heading, fontSize: 22, fontWeight: '600' } : type.body), lineHeight: undefined, color: colors.text,
              flex: 1, minHeight: input.multiline && !large ? touch * 1.75 : large ? 40 : 36, paddingHorizontal: 0, paddingTop: 2, paddingBottom: 10,
              textAlignVertical: input.multiline ? 'top' : 'center',
              // The field's own direction, not the app's: it decides which side the text starts from.
              direction, writingDirection: direction, textAlign: 'start',
            }}
          />
          {end}
        </View>
      </View>
      {error ? <View style={large && { paddingHorizontal: spacing.lg, paddingBottom: spacing.sm }}><ErrorText>{error}</ErrorText></View> : null}
      {hint && !error ? <AppText variant="caption" tone="muted" style={{ paddingHorizontal: large ? spacing.lg : spacing.xs, paddingBottom: large ? spacing.md : 0 }}>{hint}</AppText> : null}
    </View>
  );
}
