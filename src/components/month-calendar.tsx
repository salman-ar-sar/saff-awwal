import { useCalendars } from 'expo-localization';
import { useMemo, useState, type ReactNode } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';

import { toHijri } from '@/core/hijri';
import type { ServiceDate, Uuid } from '@/core/types';
import { dateParts, zone } from '@/core/zone';
import { dateFields } from '@/core/zone/zone';
import { useStoreQuery } from '@/hooks/store-provider';
import { useLocale } from '@/i18n';
import { continuous, maxWidth, radius, spacing, touch, useColors } from '@/theme';

import { AppText } from './app-text';
import { Chevron } from './chevron';
import { useHijriText, type HijriMonth } from './hijri';
import { IconButton } from './icon-button';
import { Touch } from './touch';

const firstOf = (date: ServiceDate): ServiceDate => `${date.slice(0, 8)}01`;

/** Every date of the month, from the shared calendar arithmetic. */
function monthDates(first: ServiceDate): ServiceDate[] {
  const dates: ServiceDate[] = [];
  for (let d = first; d.slice(0, 7) === first.slice(0, 7); d = zone.addDays(d, 1)) dates.push(d);
  return dates;
}

/** The side margin a calendar needs so that seven full-size targets fit across a small phone. */
export function useCalendarMargin() {
  const { width } = useWindowDimensions();
  return Math.max(0, Math.min(spacing.edge, Math.floor((Math.min(width, maxWidth) - 7 * touch) / 2)));
}

/** "Rajab – Sha’ban 1448": the Hijri months that a Gregorian month touches. */
function useHijriSpan() {
  const { t } = useLocale();
  return (dates: readonly ServiceDate[], offset: number) => {
    const [from, to] = [toHijri(dates[0]!, offset), toHijri(dates[dates.length - 1]!, offset)];
    if (!from || !to) return null;
    const month = (n: number) => t(`hijri.month.${n as HijriMonth}`);
    const dated = (d: typeof from) => t('hijri.monthYear', { month: month(d.month), year: d.year });
    if (from.month === to.month) return dated(to);
    return t('hijri.span', { from: from.year === to.year ? month(from.month) : dated(from), to: dated(to) });
  };
}

/** A month at a time. Dates with saved times are shaded, like places already taken in a row. */
export function MonthCalendar({ masjidId, start, selected = null, today, estimates = false, hijriOffset, onHijri, onMonth, onPick }: {
  masjidId: Uuid;
  /** The month to open on. */
  start: ServiceDate;
  selected?: ServiceDate | null;
  today: ServiceDate;
  /** The masjid has a location, so the dates that are not saved have estimates. */
  estimates?: boolean;
  /** Shows the Hijri dates too, by the masjid's offset. */
  hijriOffset?: number;
  onHijri?: () => void;
  /** Told the first of each month turned to. */
  onMonth?: (first: ServiceDate) => void;
  onPick: (date: ServiceDate) => void;
}) {
  const { t, list, language, formatDate } = useLocale();
  const colors = useColors();
  const weekStart = (useCalendars()[0]?.firstWeekday ?? 1) - 1; // 0 is Sunday
  const [first, setFirst] = useState(firstOf(start));
  const dates = useMemo(() => monthDates(first), [first]);
  const conflicts = useStoreQuery(`saved:${masjidId}:${first}`, (s) => s.conflicts(masjidId, dates));
  const saved = new Set(conflicts.data?.map((c) => c.date));

  const turn = (days: number) => {
    const next = firstOf(zone.addDays(first, days));
    setFirst(next);
    onMonth?.(next);
  };

  const weekdays = [0, 1, 2, 3, 4, 5, 6].map((i) => (i + weekStart) % 7) as (0 | 1 | 2 | 3 | 4 | 5 | 6)[];
  const blanks = (dateFields(first).weekday - weekStart + 7) % 7;
  const { month, year } = dateParts(first, language);
  // Whole weeks of seven equal cells. Wrapping by a percentage put dates under the wrong weekday where it rounded up.
  const cells = [...Array.from({ length: blanks }, () => null), ...dates];
  const weeks = Array.from({ length: Math.ceil(cells.length / 7) }, (_, w) => weekdays.map((_day, i) => cells[w * 7 + i] ?? null));
  // The padding is part of every cell: a cell without it is narrower, which moves the dates off their weekday.
  const cell = { flex: 1, minHeight: touch, padding: 1.5 } as const;
  // As today looks in this month, or would in its own.
  const todayFilled = selected === null && (saved.has(today) || !dates.includes(today));
  const hijriText = useHijriText();
  const spanOf = useHijriSpan();
  const span = hijriOffset === undefined ? null : spanOf(dates, hijriOffset);

  return (
    <View style={{ gap: spacing.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
        <IconButton icon="back" look="raised" label={t('calendar.previousMonth')} onPress={() => turn(-1)} />
        <View style={{ flex: 1, alignItems: 'center' }}>
          <AppText variant="bodyStrong" accessibilityLiveRegion="polite" style={{ textAlign: 'center' }}>{`${month} ${year}`}</AppText>
          {span !== null && (
            <Touch
              accessibilityRole={onHijri ? 'button' : 'text'} accessibilityLabel={span} accessibilityHint={onHijri && t('home.hijri.hint')}
              disabled={!onHijri} onPress={onHijri} frame={{ borderRadius: radius.md, minHeight: onHijri ? touch : undefined, marginVertical: onHijri ? -spacing.sm : 0 }}
              style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, paddingHorizontal: spacing.xs }} pressed={{ backgroundColor: colors.sunken }}
            >
              <AppText variant="section" accessibilityRole="none" tone={onHijri ? 'accent' : 'muted'} style={{ textAlign: 'center', flexShrink: 1 }}>{span}</AppText>
              {onHijri && <Chevron direction="down" color={colors.accent} />}
            </Touch>
          )}
        </View>
        <IconButton icon="forward" look="raised" label={t('calendar.nextMonth')} onPress={() => turn(31)} />
      </View>
      <View>
        <View style={{ flexDirection: 'row' }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {weekdays.map((d) => (
            <View key={d} style={{ flex: 1, alignItems: 'center', paddingBottom: spacing.xs }}>
              <AppText variant="caption" tone="muted" maxFontSizeMultiplier={1.15} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{t(`weekdayShort.${d}`)}</AppText>
            </View>
          ))}
        </View>
        {weeks.map((week, w) => (
          <View key={w} testID="week" style={{ flexDirection: 'row' }}>
          {week.map((date, i) => {
            if (date === null) return <View key={i} style={cell} />;
            const isToday = date === today;
            const isSaved = saved.has(date);
            const isEstimated = estimates && conflicts.data !== undefined && !isSaved;
            const hijri = hijriOffset === undefined ? null : toHijri(date, hijriOffset);
            const newMonth = hijri?.day === 1;
            const filled = date === selected || (selected === null && isToday && isSaved);
            return (
              <Pressable
                key={date}
                accessibilityRole="button"
                accessibilityState={{ selected: date === selected }}
                accessibilityLabel={list([formatDate(date), hijriText(hijri), isToday && t('calendar.today'), isSaved && t('calendar.saved'), isEstimated && t('calendar.estimated')])}
                onPress={() => onPick(date)}
                style={cell}
              >
                {({ pressed }) => (
                  <View
                    style={[
                      {
                        flex: 1, minHeight: hijri ? 52 : undefined, borderRadius: 5, alignItems: 'center', justifyContent: 'center',
                        borderWidth: isToday && !filled ? 1.5 : 0, borderColor: colors.accent,
                        backgroundColor: filled ? colors.accent : pressed ? colors.sunken : isSaved ? colors.shade : undefined,
                      },
                      continuous,
                    ]}
                  >
                    <AppText
                      variant={isSaved || filled ? 'bodyStrong' : 'body'} maxFontSizeMultiplier={1.35}
                      tone={filled ? 'onAccent' : isSaved || isToday ? 'default' : 'muted'} style={{ fontVariant: ['tabular-nums'] }}
                    >
                      {dateParts(date, language).day}
                    </AppText>
                    {isEstimated && !filled && <View testID="estimated" style={{ width: 16, borderBottomWidth: 1.5, borderStyle: 'dashed', borderColor: colors.estimate }} />}
                    {hijri && (
                      <AppText
                        variant="mark" maxFontSizeMultiplier={1.35} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}
                        tone={filled ? 'onAccent' : newMonth ? 'accent' : 'muted'} style={{ fontWeight: newMonth ? '700' : '400', fontVariant: ['tabular-nums'], paddingTop: 1 }}
                      >
                        {newMonth ? `1 ${t(`hijri.monthShort.${hijri.month as HijriMonth}`)}` : hijri.day}
                      </AppText>
                    )}
                  </View>
                )}
              </Pressable>
            );
          })}
          </View>
        ))}
      </View>
      {/* Every date already says which it is to a screen reader. */}
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.lg, rowGap: spacing.xs }}>
        <KeyEntry label={t('calendar.key.saved')}><View style={[swatch, { backgroundColor: colors.shade }]} /></KeyEntry>
        {estimates && (
          <KeyEntry label={t('calendar.key.estimated')}><View style={{ width: 16, borderBottomWidth: 1.5, borderStyle: 'dashed', borderColor: colors.estimate }} /></KeyEntry>
        )}
        <KeyEntry label={t('calendar.key.today')}>
          <View style={[swatch, todayFilled ? { backgroundColor: colors.accent } : { borderWidth: 1.5, borderColor: colors.accent }]} />
        </KeyEntry>
      </View>
    </View>
  );
}

const swatch = { width: 16, height: 16, borderRadius: 4 } as const;

function KeyEntry({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
      {children}
      <AppText variant="label" tone="muted">{label}</AppText>
    </View>
  );
}
