import type { ReactNode } from 'react';
import { useWindowDimensions, View, type PressableInstance } from 'react-native';

import { AppText } from '@/components/app-text';
import { Badge } from '@/components/badge';
import { Button } from '@/components/button';
import { Figures, useTimeLabel, useTimeNote } from '@/components/time-cell';
import { Touch } from '@/components/touch';
import type { MonthlyCell } from '@/core/types';
import type { Photo } from '@/data/photos';
import { useLocale } from '@/i18n';
import { gapFor, type Field } from '@/screens/editor/draft';
import { useIssueText } from '@/screens/editor/issue-text';
import { PhotoStrip } from '@/screens/scan/photo-view';
import { continuous, radius, spacing, useColors } from '@/theme';

import { PhotoRow } from './photo-parts';
import { dayDraft, needsLook, printedBlank, type CheckedDay, type ReviewCell } from './review';
import { useReason } from './words';

const CARRIED: readonly NonNullable<MonthlyCell['carried']>[] = ['ditto', 'merged', 'blank', 'change'];

/** One day: its printed line, every time read from it, and whatever still needs the user. */
export function DayCard({ day, photo, timezone, already, active, cellRef, onOpen, onDate, onOut, onAccept, below, onBelow }: {
  day: CheckedDay;
  photo: Photo;
  timezone: string;
  /** Its date has saved times. */
  already: boolean;
  /** The field the pad is open on. */
  active: Field | null;
  cellRef: (node: PressableInstance | null) => void;
  onOpen: (field: Field) => void;
  onDate: () => void;
  onOut: () => void;
  onAccept: () => void;
  /** Undated rows that can take the dates after this one. */
  below: number;
  onBelow: () => void;
}) {
  const { t, list, formatDate, formatDay } = useLocale();
  const issueText = useIssueText();
  const reason = useReason();
  const { fontScale } = useWindowDimensions();
  const title = day.date === null ? t('monthly.day.undated') : formatDay(day.date);
  const spoken = day.date === null ? t('monthly.day.undated') : formatDate(day.date);
  const left = day.cells.filter((c) => c.open).length;

  if (day.out) {
    return (
      <Frame>
        <Head title={title} spoken={list([spoken, t('monthly.day.out')])} badge={<Badge tone="muted" label={t('monthly.day.out')} />} />
        <PhotoRow photo={photo} box={day.box} label={t('monthly.day.line', { date: spoken })} />
        <Button compact variant="secondary" title={t('monthly.day.include')} accessibilityLabel={list([t('monthly.day.include'), spoken])} onPress={onOut} style={{ alignSelf: 'flex-start' }} />
      </Frame>
    );
  }

  const times = dayDraft(day, day.date ?? '').times;
  const problems = [...day.errors.filter((i) => i.code !== 'missing_adhan'), ...day.warnings];
  const outlined = (c: ReviewCell) => (active === c.field ? 'active' : problems.some((i) => i.field === c.field) ? 'problem' : null);
  const tile = (c: ReviewCell) => (
    <Tile
      key={c.field} cell={c} look={outlined(c)} minWidth={98 * fontScale} ref={active === c.field ? cellRef : undefined} onPress={() => onOpen(c.field)}
      gap={day.date === null ? null : gapFor(c.field, times, day.date, timezone)}
      problem={list([c.filled && t('monthly.filled'), c.cell?.carried && c.typed === null && t(`monthly.carried.${c.cell.carried}`), ...problems.filter((i) => i.field === c.field).map(issueText), c.open && reason(c.why)])}
    />
  );
  // Empty beside the photo, where there is something to see there.
  const beside = day.cells.filter((c) => c.at === undefined && c.cell !== null && !(printedBlank(c.cell) && !c.open));
  const carried = CARRIED.flatMap((kind) => {
    const own = day.cells.filter((c) => c.typed === null && c.at !== undefined && c.cell?.carried === kind);
    if (own.length === 0) return [];
    const all = own.length === day.cells.filter((c) => c.at !== undefined).length;
    return [all ? t(`monthly.carried.${kind}.all`) : t('monthly.carried', { fields: list(own.map((c) => t(`field.${c.field}`))), what: t(`monthly.carried.${kind}`) })];
  });
  return (
    <Frame>
      <Head
        title={title} spoken={spoken}
        badge={<Badge tone={needsLook(day) ? 'muted' : 'accent'} label={left > 0 ? t('monthly.day.left', { count: left }) : t(needsLook(day) ? 'monthly.day.check' : 'monthly.day.ready')} />}
      />
      <PhotoRow photo={photo} box={day.box} label={t('monthly.day.line', { date: spoken })} />
      {day.date === null && <AppText variant="label" tone="warning">{t('monthly.day.undated.body')}</AppText>}
      {day.twice && <AppText variant="label" tone="danger">{t('monthly.day.twice')}</AppText>}
      {already && <AppText variant="label" tone="muted">{t('monthly.day.already')}</AppText>}
      {day.clockChange && <AppText variant="label" tone="muted">{t('monthly.day.clocks')}</AppText>}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.joint }}>{day.cells.filter((c) => !beside.includes(c)).map(tile)}</View>
      {beside.map((c) => (
        <View key={c.field} style={{ gap: spacing.xs }}>
          <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'stretch' }}>
            <View style={{ flex: 1, justifyContent: 'center' }}><PhotoStrip photo={photo} box={c.cell!.box} label={t('monthly.strip', { field: t(`field.${c.field}`) })} /></View>
            <View style={{ width: Math.min(160, 118 * fontScale) }}>{tile(c)}</View>
          </View>
          {c.open && <AppText variant="caption" tone="warning" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">{reason(c.why)}</AppText>}
        </View>
      ))}
      {carried.map((line) => <AppText key={line} variant="caption" tone="muted" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">{line}</AppText>)}
      {problems.map((i) => <AppText key={`${i.code}${i.field}`} variant="label" tone={i.severity === 'block' ? 'danger' : 'warning'}>{issueText(i)}</AppText>)}
      {day.errors.length === 0 && day.warnings.length > 0 && (
        <Button compact variant="secondary" title={t('monthly.day.accept')} accessibilityLabel={list([t('monthly.day.accept'), spoken])} onPress={onAccept} style={{ alignSelf: 'flex-start' }} />
      )}
      {below > 0 && <Button compact variant="secondary" title={t('monthly.day.below', { count: below })} onPress={onBelow} style={{ alignSelf: 'flex-start' }} />}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
        <Button compact variant="secondary" title={t(day.date === null ? 'monthly.day.date' : 'monthly.day.date.change')} accessibilityLabel={list([t(day.date === null ? 'monthly.day.date' : 'monthly.day.date.change'), day.date !== null && spoken])} onPress={onDate} />
        <Button compact variant="secondary" title={t('monthly.day.leaveOut')} accessibilityLabel={list([t('monthly.day.leaveOut'), spoken])} onPress={onOut} />
      </View>
    </Frame>
  );
}

function Frame({ children }: { children: ReactNode }) {
  const colors = useColors();
  return <View style={[{ backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.md, gap: spacing.sm, marginBottom: spacing.md }, continuous]}>{children}</View>;
}

function Head({ title, spoken, badge }: { title: string; spoken: string; badge: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm }}>
      <AppText variant="heading" accessibilityLabel={spoken} style={{ flexShrink: 1 }}>{title}</AppText>
      {badge}
    </View>
  );
}

/** One time, small enough for a whole day to be seen at once. */
function Tile({ cell, look, gap, problem, minWidth, onPress, ref }: {
  cell: ReviewCell;
  look: 'active' | 'problem' | null;
  gap: ReturnType<typeof gapFor>;
  problem: string;
  minWidth: number;
  onPress: () => void;
  ref?: (node: PressableInstance | null) => void;
}) {
  const { t } = useLocale();
  const colors = useColors();
  const { field, at, estimated } = cell;
  const label = useTimeLabel()({ label: t(`field.${field}`), value: at, estimated, gap, problem });
  const note = useTimeNote()(field, at);
  const outline = look === 'active' ? colors.accent : look === 'problem' || cell.open ? colors.warning : estimated ? colors.estimate : 'transparent';
  return (
    <Touch
      ref={ref} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: look === 'active' }} onPress={onPress}
      frame={[
        {
          flexGrow: 1, flexBasis: minWidth, minHeight: 56, borderRadius: radius.sm, borderWidth: 2, borderColor: outline, borderStyle: estimated && look === null ? 'dashed' : 'solid',
          backgroundColor: look === 'active' ? colors.accentSoft : estimated ? colors.estimateSoft : cell.open ? undefined : colors.background,
        },
        continuous,
      ]}
      style={{ alignItems: 'center', justifyContent: 'center', paddingHorizontal: 2, paddingVertical: spacing.xs }}
      pressed={{ backgroundColor: colors.sunken }}
    >
      <AppText variant="caption" tone="muted" style={{ textAlign: 'center' }}>{t(`field.${field}`)}</AppText>
      <Figures value={at} variant="timeStrong" tone={estimated ? 'estimate' : 'default'} />
      {estimated && <AppText variant="mark" tone="estimate">{t('time.estimate')}</AppText>}
      {cell.filled && <AppText variant="mark" tone="muted" style={{ textAlign: 'center' }}>{t('monthly.filled')}</AppText>}
      {!!note && <AppText variant="caption" tone="muted" style={{ textAlign: 'center' }}>{note}</AppText>}
    </Touch>
  );
}
