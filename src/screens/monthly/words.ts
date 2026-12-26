import type { MonthlyIssueCode } from '@/core/types';
import { dateParts } from '@/core/zone';
import { useLocale } from '@/i18n';

import type { TimetableDraft } from './draft';

/** "December 2026" */
export function useMonthName() {
  const { language } = useLocale();
  return (month: string) => {
    const { month: name, year } = dateParts(`${month}-01`, language);
    return `${name} ${year}`;
  };
}

/** Every month the timetable is read for: "November 2026, December 2026" */
export function useMonthsTitle() {
  const { list } = useLocale();
  const monthName = useMonthName();
  return ({ month, months }: Pick<TimetableDraft, 'month' | 'months'>) =>
    list([...new Set([month, ...Object.values(months ?? {})])].filter((m) => m !== null).sort().map(monthName));
}

/** Why a time was left empty. */
export function useReason() {
  const { t } = useLocale();
  return (why: MonthlyIssueCode | null) => {
    switch (why) {
      case 'jump': return t('monthly.why.jump');
      case 'out_of_order': return t('monthly.why.out_of_order');
      case 'iqama_before_adhan': return t('monthly.why.iqama_before_adhan');
      case 'not_this_prayer': return t('monthly.why.not_this_prayer');
      case 'odd_iqama': return t('monthly.why.odd_iqama');
      case 'spans_unclear': return t('monthly.why.spans_unclear');
      case 'pages_disagree': return t('monthly.why.pages_disagree');
      default: return t('monthly.why.unclear');
    }
  };
}
