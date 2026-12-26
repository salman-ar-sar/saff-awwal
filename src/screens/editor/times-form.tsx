import type { ReactNode, RefCallback } from 'react';
import { View, type PressableInstance } from 'react-native';

import { AppText } from '@/components/app-text';
import { TimeCell } from '@/components/time-cell';
import { TimesHeader, TimesRow, useStackedTimes } from '@/components/times-table';
import type { Issue } from '@/core/types';
import type { DayDraft } from '@/data/contract';
import { useLocale } from '@/i18n';
import { spacing } from '@/theme';

import { gapFor, isAdhan, PRAYERS, type Field } from './draft';
import { useIssueText } from './issue-text';

interface TimesFormProps {
  draft: DayDraft;
  timezone: string;
  issues: Issue[];
  /** Left empty because the photo of the board was not clear there. */
  unclear?: Field[];
  /** The field being typed into, and what is typed so far. */
  active: { field: Field; typing: string | undefined } | null;
  onOpen: (field: Field) => void;
  /** Off where the Friday times do not apply. */
  jumuah?: boolean;
  /** Which times are the app's own, where an Iqama can be too. */
  guessed?: (field: Field) => boolean;
  /** Anything more to say under a row. */
  notes?: (fields: Field[]) => ReactNode;
  cellRef: (field: Field) => RefCallback<PressableInstance>;
}

/** The day as the masjid's board has it. Also what a scanned board will be reviewed in. */
export function TimesForm({ draft, timezone, issues, unclear = [], active, onOpen, jumuah = true, guessed, notes, cellRef }: TimesFormProps) {
  const { t } = useLocale();
  const issueText = useIssueText();
  const stacked = useStackedTimes();
  const { times, date, estimatedAdhans } = draft;

  const cell = (field: Field, side: 'start' | 'end' | 'both', caption?: string) => {
    const own = issues.filter((i) => i.field === field);
    const isActive = active?.field === field;
    const doubt = unclear.includes(field) ? t('scan.unclear.field', { field: t(`field.${field}`) }) : null;
    return (
      <TimeCell
        ref={cellRef(field)}
        field={field}
        side={side}
        caption={stacked ? undefined : caption}
        optional={field === 'jumuahSalah'}
        label={t(`field.${field}`)}
        value={times[field]}
        estimated={guessed ? guessed(field) : isAdhan(field) && estimatedAdhans.includes(field)}
        gap={gapFor(field, times, date, timezone)}
        error={own.some((i) => i.severity === 'block')}
        warning={doubt !== null || own.some((i) => i.severity === 'warn')}
        problem={[...own.map(issueText), ...(doubt ? [doubt] : [])].join(' ') || null}
        active={isActive}
        typing={isActive ? active.typing : undefined}
        onPress={() => onOpen(field)}
      />
    );
  };
  // The cell already reads its own problem aloud, so the visible copy is hidden from screen readers.
  const below = (...fields: Field[]) => {
    const [wrong, more] = [problems(fields), notes?.(fields)];
    return wrong || more ? <>{wrong}{more}</> : null;
  };
  const problems = (fields: Field[]) => {
    const own = issues.filter((i) => (fields as string[]).includes(i.field));
    const doubts = fields.filter((f) => unclear.includes(f) && !own.some((i) => i.field === f));
    if (own.length + doubts.length === 0) return null;
    return (
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {own.map((i) => (
          <AppText key={`${i.code}${i.field}`} variant="label" tone={i.severity === 'block' ? 'danger' : 'warning'}>{issueText(i)}</AppText>
        ))}
        {doubts.map((f) => <AppText key={f} variant="label" tone="warning">{t('scan.unclear.field', { field: t(`field.${f}`) })}</AppText>)}
      </View>
    );
  };

  const columns = [t('column.adhan'), t('column.iqama')] as const;
  const friday = [t('field.khutbah.short'), t('field.jumuahSalah.short')] as const;
  return (
    <View style={{ gap: spacing.lg }}>
      <View>
        <TimesHeader headings={columns} />
        <View style={{ gap: spacing.joint }}>
          {PRAYERS.map((p) => (
            <TimesRow
              key={p} name={t(`prayer.${p}`)} headings={columns}
              first={cell(p, 'start')} second={cell(`${p}Iqama`, 'end')} below={below(p, `${p}Iqama`)}
            />
          ))}
        </View>
      </View>

      <View style={{ gap: spacing.joint }}>
        <TimesRow name={t('prayer.sunrise')} first={cell('sunrise', 'both')} below={below('sunrise')} />
        {jumuah && (
          <>
            <TimesRow
              name={t('prayer.jumuah')} headings={friday}
              first={cell('khutbah', 'start', friday[0])} second={cell('jumuahSalah', 'end', friday[1])} below={below('khutbah', 'jumuahSalah')}
            />
            <AppText variant="caption" tone="muted" style={{ paddingTop: spacing.xs }}>{t('editor.jumuah.hint')}</AppText>
          </>
        )}
      </View>
    </View>
  );
}
