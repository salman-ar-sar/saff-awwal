import { getCalendars } from 'expo-localization';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { AppText } from '@/components/app-text';
import { Badge } from '@/components/badge';
import { Button } from '@/components/button';
import { Chevron } from '@/components/chevron';
import { HijriSheet, useHijriText } from '@/components/hijri';
import { useStackedTimes } from '@/components/times-table';
import { Touch } from '@/components/touch';
import { hasTimes, type DayField } from '@/core/next';
import type { EpochMs, HijriDate, ResolvedDay } from '@/core/types';
import { sameZone } from '@/core/zone';
import type { Masjid } from '@/data/contract';
import { useLocale } from '@/i18n';
import { radius, spacing, touch, useColors } from '@/theme';

import { ChangeSheet } from './change-sheet';
import { canConfirm, estimateOf, type EstimateSummary } from './estimate';
import { EstimateSheet } from './estimate-sheet';
import { useShortDate } from './words';

export interface DayHeadingProps {
  masjid: Masjid;
  day: ResolvedDay;
  saved: boolean;
  hijri: HijriDate | null;
  /** Today's, for the Hijri sheet. */
  maghrib?: EpochMs | null;
}

/** Which date the table is for, in both calendars, and where its times came from. */
export function DayHeading({ masjid, day, saved, hijri, maghrib }: DayHeadingProps) {
  const { t, formatDate, formatDay } = useLocale();
  const colors = useColors();
  const stacked = useStackedTimes();
  const hijriText = useHijriText()(hijri);
  const [changingHijri, setChangingHijri] = useState(false);
  // Kept as it was when opened: the day shown can move on while the sheet is up.
  const [changing, setChanging] = useState<{ day: ResolvedDay; saved: boolean } | null>(null);
  return (
    <View style={{ gap: spacing.xs }}>
      <View style={{ flexDirection: stacked ? 'column' : 'row', alignItems: stacked ? 'flex-start' : 'center', gap: spacing.md }}>
        <View style={{ flex: stacked ? undefined : 1, alignItems: 'flex-start' }}>
          <AppText variant="bodyStrong" accessibilityRole="header" accessibilityLabel={formatDate(day.date)}>{formatDay(day.date)}</AppText>
          {hijriText && (
            <Touch
              accessibilityRole="button" accessibilityLabel={hijriText} accessibilityHint={t('home.hijri.hint')} onPress={() => setChangingHijri(true)} ink="accent"
              frame={{ minHeight: touch, borderRadius: radius.sm, marginVertical: -spacing.sm }}
              style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }} pressed={{ opacity: 0.6 }}
            >
              <AppText variant="section" accessibilityRole="none" tone="accent" style={{ flexShrink: 1 }}>{hijriText}</AppText>
              <View style={{ paddingBottom: spacing.xs }}><Chevron direction="down" color={colors.accent} /></View>
            </Touch>
          )}
        </View>
        {hasTimes(day) && (
          <Button
            compact variant="secondary" icon="edit" title={t('home.edit.short')} accessibilityLabel={t('home.edit', { date: formatDate(day.date) })}
            onPress={() => setChanging({ day, saved })}
          />
        )}
      </View>
      <DayOrigin masjid={masjid} day={day} saved={saved} />
      {changingHijri && <HijriSheet masjid={masjid} maghrib={maghrib} onClose={() => setChangingHijri(false)} />}
      {changing && <ChangeSheet masjidId={masjid.id} {...changing} onClose={() => setChanging(null)} />}
    </View>
  );
}

/** What of a day is the app's own, and the ways to put the masjid's times in its place. */
export function DayOrigin({ masjid, day, saved }: Pick<DayHeadingProps, 'masjid' | 'day' | 'saved'>) {
  const { t } = useLocale();
  const colors = useColors();
  // Kept as it was when opened: the day shown can move on while someone is checking it against a board.
  const [checking, setChecking] = useState<{ day: ResolvedDay; saved: boolean; confirming: boolean } | null>(null);
  const summary = estimateOf(day);
  const confirmable = canConfirm(day);
  const scannable = !!summary && !saved;
  const elsewhere = !sameZone(getCalendars()[0]?.timeZone, masjid.timezone);
  return (
    <>
      {summary && <EstimateLine summary={summary} day={day} color={colors.estimate} onPress={() => setChecking({ day, saved, confirming: false })} />}
      {(confirmable || scannable) && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, paddingTop: spacing.xs }}>
          {confirmable && <Button compact variant="secondary" title={t('estimate.confirm')} onPress={() => setChecking({ day, saved, confirming: true })} />}
          {scannable && (
            <Button
              compact variant="secondary" icon="camera" title={t('scan.title')}
              onPress={() => router.push({ pathname: '/masjid/[id]/scan', params: { id: masjid.id, date: day.date } })}
            />
          )}
        </View>
      )}
      {elsewhere && <AppText variant="caption" tone="muted">{t('home.otherZone', { timezone: masjid.timezone.replaceAll('_', ' ') })}</AppText>}
      {checking && <EstimateSheet masjid={masjid} {...checking} onClose={() => setChecking(null)} />}
    </>
  );
}

/** More names than this say no more than the marks in the table do. */
const NAMED = 3;

function EstimateLine({ summary, day, color, onPress }: { summary: EstimateSummary; day: ResolvedDay; color: string; onPress: () => void }) {
  const { t, list } = useLocale();
  const shortDate = useShortDate();
  const { estimated, calculated, moved, from, low, whole } = summary;
  const about = (fields: DayField[], what: string) =>
    whole || fields.length > NAMED ? what : t('estimate.fields', { fields: list(fields.map((f) => t(`field.${f}`))), what });
  const purelyCalculated = (whole || calculated.length > NAMED) && estimated.length + moved.length === 0;
  const lines = purelyCalculated ? [] : [
    estimated.length > 0 && (from || low) && about(estimated, list([from && t('estimate.from', { date: shortDate(from, day.date) }), low && t('estimate.low')])),
    moved.length > 0 && about(moved, t('estimate.moved')),
    // Some of a day's estimates may rest on saved dates and others, such as a Fajr the board never shows, on nothing.
    calculated.length > 0 && (calculated.length > NAMED ? t('estimate.calculated')
      : t('estimate.fields', { fields: list(calculated.map((f) => t(`field.${f}`))), what: t('estimate.calculated') })),
  ].filter((line) => line !== false);
  const badge = t(purelyCalculated ? 'estimate.calculated' : 'estimate.badge');
  return (
    <Touch
      accessibilityRole="button" accessibilityLabel={list([badge, ...lines])} accessibilityHint={t('estimate.hint')} onPress={onPress} ink="estimate"
      frame={{ minHeight: touch, borderRadius: radius.sm }} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }} pressed={{ opacity: 0.6 }}
    >
      <View style={{ flexShrink: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: spacing.sm, rowGap: spacing.xs }}>
        <Badge tone="estimate" label={badge} />
        {lines.map((line) => <AppText key={line} variant="label" tone="estimate" style={{ flexShrink: 1 }}>{line}</AppText>)}
      </View>
      <Chevron color={color} />
    </Touch>
  );
}
