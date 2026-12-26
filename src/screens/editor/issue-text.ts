import type { Issue } from '@/core/types';
import { useLocale, type MessageKey } from '@/i18n';

import type { Field } from './draft';

export function useIssueText() {
  const { t } = useLocale();
  return (issue: Issue) => {
    const field = t(`field.${issue.field as Field}` as Extract<MessageKey, `field.${Field}`>);
    // Same codes, but a different thing to look at. The code list is shared with the stored data.
    if (issue.code === 'gap_over_90' && issue.params?.from !== undefined) {
      return t('issue.night_too_late', { field, previous: t(issue.params.from === 'asr' ? 'prayer.asr' : 'prayer.maghrib') });
    }
    if (issue.code === 'out_of_order' && issue.params?.before === 'dhuhr') return t('issue.before_dhuhr', { field });
    if (issue.code === 'jump_over_15' && issue.params?.of === 'gap') return t('issue.gap_changed', { field });
    return issue.code === 'salah_before_khutbah' ? t('issue.salah_before_khutbah') : t(`issue.${issue.code}`, { field });
  };
}
