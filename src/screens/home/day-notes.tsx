import { View } from 'react-native';

import { AppText } from '@/components/app-text';
import { Notice } from '@/components/notice';
import { hasTimes } from '@/core/next';
import type { ResolvedDay } from '@/core/types';
import { useLocale } from '@/i18n';
import { useIssueText } from '@/screens/editor/issue-text';
import { spacing } from '@/theme';

import { isLeftOut, missingAdhans } from './estimate';

/** Why a time is missing, or does not add up. Warnings are left to where times are saved, and accepted there. */
export function DayNotes({ day }: { day: ResolvedDay }) {
  const { t, list } = useLocale();
  const issueText = useIssueText();
  if (!hasTimes(day)) return null;
  const { events, sunTooHigh } = missingAdhans(day);
  const problems = day.issues.filter((i) => i.severity === 'block');
  if (events.length + problems.length === 0) return null;
  return (
    <View style={{ gap: spacing.md }}>
      {events.length > 0 && (
        <AppText variant="label" tone="muted">
          {t(sunTooHigh ? 'estimate.missing.sun' : 'estimate.missing.other', { prayers: list(events.map((e) => t(`prayer.${e}`))) })}
        </AppText>
      )}
      {problems.length > 0 && (
        <Notice>
          {problems.map((i) => (
            <AppText key={`${i.code}${i.field}`} variant="label">
              {isLeftOut(i, day) ? t('notice.leftOut', { field: t(`field.${i.field as 'fajrIqama'}`) }) : issueText(i)}
            </AppText>
          ))}
        </Notice>
      )}
    </View>
  );
}
