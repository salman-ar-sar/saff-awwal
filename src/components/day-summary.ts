import type { StoredDay } from '@/data/contract';
import { useLocale } from '@/i18n';

/** One line that tells two saved days apart: `seen` as a board writes times, `spoken` in full. */
export function useDaySummary() {
  const { t, list, formatTime, boardTime } = useLocale();
  return (day: StoredDay) => {
    const { fajr, maghrib } = day.adhan;
    const estimates = day.estimatedAdhans.length > 0 ? t('history.estimates', { count: day.estimatedAdhans.length }) : null;
    return {
      seen: t('history.summary', { fajr: boardTime('fajr', fajr), maghrib: boardTime('maghrib', maghrib) }),
      spoken: list([t('history.summary', { fajr: formatTime(fajr), maghrib: formatTime(maghrib) }), estimates]),
      /** How many of its Adhan times are still the app's own. Nobody has confirmed them, and nothing may say so. */
      estimates,
    };
  };
}
