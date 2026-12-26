import type { Ref } from 'react';
import { useWindowDimensions, View, type PressableInstance } from 'react-native';

import { boardParts, timeParts } from '@/core/time';
import type { OverrideField, WallMinutes } from '@/core/types';
import { useLocale } from '@/i18n';
import { continuous, radius, spacing, type, useColors } from '@/theme';

import { AppText, type AppTextProps } from './app-text';
import { Touch } from './touch';

export interface TimeGap { minutes: number; from: 'adhan' | 'khutbah' }

interface TimeLabel {
  /** Full field name for a screen reader, such as "Dhuhr Iqama". */
  label: string;
  value: WallMinutes | undefined;
  /** Filled in by the app, not taken from the masjid. Always shown with the word, never by colour alone. */
  estimated?: boolean;
  /** Minutes after the Adhan (or Khutbah). */
  gap?: TimeGap | null;
  /** The board may well not show it, so an empty one is not missing. */
  optional?: boolean;
  /** Read aloud after the time: the text of an error or warning shown beside the field. */
  problem?: string | null;
}

/** AM and PM are always spoken, even where the screen leaves them out as a board does. */
export function useTimeLabel() {
  const { t, list, formatTime } = useLocale();
  return ({ label, value, estimated, gap, optional, problem }: TimeLabel) =>
    list([
      label,
      value === undefined ? t(optional ? 'common.optional' : 'time.empty') : formatTime(value),
      estimated ? t('time.estimate') : null,
      gap ? t(gap.from === 'adhan' ? 'time.gap.spoken' : 'time.gap.khutbah', { count: gap.minutes }) : null,
      problem,
    ]);
}

/**
 * Room for "12:49" in a text style, so that headings and times share one edge and colons line up. The widest system
 * font measured is San Francisco: 2.83 times its size in semibold, 2.91 in bold for people who turn on Bold Text.
 */
export function useFiguresWidth(variant: 'field' | 'time' | 'timeStrong') {
  const { fontScale } = useWindowDimensions();
  return Math.ceil(type[variant].fontSize * 3 * fontScale);
}

/** What a board would add under a time: AM or PM where it is unusual, and the next day. */
export function useTimeNote() {
  const { t, list, language, clock } = useLocale();
  return (field: OverrideField, value: WallMinutes | undefined) =>
    value === undefined ? '' : list([boardParts(field, value, { lang: language, clock }).period, value >= 1440 && t('time.nextDay')]);
}

/** How far from the end of a tile its digits stop. */
export const TILE_EDGE = 14;
const TILE_HEIGHT = 52;

/** The digits of one time, ending at the physical right of a box in both languages. A wider font widens it: a time is never cut short. */
export function Figures({ value, text, variant, tone, dashed = false }: {
  value: WallMinutes | undefined;
  /** Shown instead of the value while it is being typed. */
  text?: string;
  variant: 'field' | 'time' | 'timeStrong';
  tone: AppTextProps['tone'];
  /** The estimate's dashed line, where the word stands beside the prayer's name instead. */
  dashed?: boolean;
}) {
  const { language, clock } = useLocale();
  const colors = useColors();
  const width = useFiguresWidth(variant);
  const shown = text ?? (value === undefined ? undefined : timeParts(value, { lang: language, clock }).time);
  return (
    <View testID="figures" style={{ direction: 'ltr', minWidth: width, alignItems: 'flex-end' }}>
      <View>
        <AppText variant={variant} tone={shown === undefined ? 'muted' : tone} numberOfLines={1}>{shown ?? '–'}</AppText>
        {dashed && <View style={{ borderBottomWidth: 2, borderStyle: 'dashed', borderColor: colors.estimate }} />}
      </View>
    </View>
  );
}

export interface TimeCellProps extends TimeLabel {
  field: OverrideField;
  error?: boolean;
  warning?: boolean;
  /** The field the number pad is filling in, with what has been typed so far. */
  active?: boolean;
  typing?: string;
  /** Which corners are on the outside of the row. */
  side?: 'start' | 'end' | 'both';
  /** Which of the row's times it is, where no column heading says so. */
  caption?: string;
  onPress: () => void;
  ref?: Ref<PressableInstance>;
}

/** One time to fill in. White when it is set, an outline when it is missing, dashed and cool when the app guessed it. */
export function TimeCell(props: TimeCellProps) {
  const { field, value, estimated = false, gap, optional = false, caption, error = false, warning = false, active = false, typing, side = 'both', onPress, ref } = props;
  const { t } = useLocale();
  const colors = useColors();
  const label = useTimeLabel()(props);
  const { fontScale } = useWindowDimensions();
  const guess = estimated && typing === undefined;
  const empty = typing === undefined ? value === undefined : false;
  const note = useTimeNote()(field, typing === undefined ? value : undefined);
  const outline = active ? { width: 2.5, color: colors.accent, style: 'solid' }
    : error ? { width: 2, color: colors.danger, style: 'solid' }
    : warning ? { width: 2, color: colors.warning, style: 'solid' }
    : guess ? { width: 1.5, color: colors.estimate, style: 'dashed' }
    : empty ? { width: 1.5, color: colors.control, style: 'solid' }
    : null;
  const inner = 3;
  const start = side === 'end' ? inner : radius.md;
  const end = side === 'start' ? inner : radius.md;
  const line = outline?.width ?? 0;
  const digits = type.field.lineHeight * fontScale;
  const beside = (digits - type.caption.lineHeight * fontScale) / 2;
  const minutes = gap && typing === undefined ? (
    <AppText variant="caption" tone="muted" style={{ fontVariant: ['tabular-nums'] }}>{t('time.gap', { count: gap.minutes })}</AppText>
  ) : null;
  const lead = caption === undefined ? minutes : <AppText variant="caption" tone="muted">{caption}</AppText>;
  const fill = active ? colors.accentSoft : guess ? colors.estimateSoft : empty ? 'transparent' : colors.surface;

  return (
    <Touch
      ref={ref}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: active }}
      onPress={onPress}
      // The outline takes its width from the padding, so a tile never changes size when it is chosen.
      // Digits keep to one line across the row, whatever stands under them. What does not fit before them goes below.
      style={{
        flexDirection: 'row-reverse', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-start', alignContent: 'flex-start', columnGap: spacing.xs,
        paddingHorizontal: TILE_EDGE - line, paddingTop: Math.max(6, (TILE_HEIGHT - digits) / 2) - line, paddingBottom: 6 - line,
      }}
      pressed={{ backgroundColor: colors.sunken }}
      frame={[
        {
          flexGrow: 1, minHeight: TILE_HEIGHT,
          borderTopStartRadius: start, borderBottomStartRadius: start, borderTopEndRadius: end, borderBottomEndRadius: end,
          borderWidth: line, borderColor: outline?.color, borderStyle: (outline?.style ?? 'solid') as 'solid' | 'dashed',
          backgroundColor: fill,
        },
        continuous,
      ]}
    >
      <View style={{ alignItems: 'flex-end', maxWidth: '100%' }}>
        {empty && optional ? (
          <View style={{ minHeight: digits, justifyContent: 'center' }}><AppText variant="label" tone="muted">{t('common.optional')}</AppText></View>
        ) : <Figures value={value} text={typing} variant="field" tone={guess ? 'estimate' : 'default'} />}
        {guess && <AppText variant="mark" tone="estimate">{t('time.estimate')}</AppText>}
        {!!note && <AppText variant="caption" tone="muted">{note}</AppText>}
        {caption !== undefined && minutes}
      </View>
      {lead && <View style={{ marginTop: beside }}>{lead}</View>}
    </Touch>
  );
}
