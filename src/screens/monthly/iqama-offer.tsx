import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Notice } from '@/components/notice';
import { useLocale } from '@/i18n';
import { Gaps } from '@/screens/iqama/gaps';
import { spacing } from '@/theme';

import { missingIqamas, type CheckedDay, type IqamasFor } from './review';

/** A printed month often has no Iqama, and the gap after the Adhan hardly changes. So all its days can be confirmed at once. */
export function IqamaOffer({ days, on, iqamasFor, onChange }: { days: readonly CheckedDay[]; on: boolean; iqamasFor: IqamasFor; onChange: (on: boolean) => void }) {
  const { t } = useLocale();
  const active = days.filter((d) => !d.out && !d.saved && d.date !== null);
  if (on) {
    const count = active.filter((d) => d.cells.some((c) => c.filled)).length;
    return (
      <Notice title={t('monthly.iqama.confirmed', { count })}>
        <AppText variant="label">{t('monthly.iqama.confirmed.body')}</AppText>
        <Button compact variant="secondary" title={t('monthly.iqama.undo')} onPress={() => onChange(false)} style={{ alignSelf: 'flex-start', marginTop: spacing.sm }} />
      </Notice>
    );
  }
  const found = active.map((day) => ({ day, times: missingIqamas(day, iqamasFor) })).filter(({ times }) => Object.keys(times).length > 0);
  if (found.length === 0) {
    const none = active.length > 0 && active.every((d) => !d.cells.some((c) => c.field.endsWith('Iqama') && c.cell));
    return none ? <Notice>{t('monthly.iqama.none')}</Notice> : null;
  }
  return (
    <Notice title={t('monthly.iqama.missing', { count: found.length })}>
      <Gaps
        days={found.map(({ day, times }) => ({ date: day.date!, times, adhan: Object.fromEntries(day.cells.flatMap((c) => (c.at === undefined ? [] : [[c.field, c.at]]))) }))}
      />
      <Button compact variant="secondary" title={t('monthly.iqama.confirm', { count: found.length })} onPress={() => onChange(true)} style={{ alignSelf: 'flex-start', marginTop: spacing.sm }} />
    </Notice>
  );
}
