import { useState } from 'react';
import { View } from 'react-native';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { ChoiceList } from '@/components/choice-list';
import { Notice } from '@/components/notice';
import { Sheet } from '@/components/sheet';
import type { ServiceDate } from '@/core/types';
import { useLocale } from '@/i18n';
import { spacing } from '@/theme';

/** What the user should know before the days are saved. */
export interface BeforeSaving {
  count: number;
  /** Dates that have saved times already. */
  taken: ServiceDate[];
  /** Dates with changes for the day only. */
  changed: ServiceDate[];
  /** Dates with an Iqama that was printed, not clear, and is still empty. */
  gaps: ServiceDate[];
}

export function SaveSheet({ before: { count, taken, changed, gaps }, busy, onSave, onClose }: {
  before: BeforeSaving;
  busy: boolean;
  onSave: (taken: 'keep' | 'replace') => void;
  onClose: () => void;
}) {
  const { t, formatDay } = useLocale();
  const [choice, setChoice] = useState<'keep' | 'replace'>('keep');
  const saving = choice === 'keep' ? count - taken.length : count;
  const dates = (days: ServiceDate[]) => <View>{days.map((d) => <AppText key={d} variant="label">{formatDay(d)}</AppText>)}</View>;
  return (
    <Sheet visible title={t('monthly.save.title')} onClose={onClose} locked={busy}>
      {taken.length > 0 && (
        <View style={{ gap: spacing.md }}>
          <AppText>{t('monthly.save.taken', { count: taken.length })}</AppText>
          {dates(taken)}
          <ChoiceList
            label={t('monthly.save.title')} value={choice} onChange={setChoice}
            choices={[
              { value: 'keep', label: t('monthly.save.keep'), detail: t('monthly.save.keep.detail') },
              { value: 'replace', label: t('monthly.save.replace'), detail: t('monthly.save.replace.detail') },
            ]}
          />
        </View>
      )}
      {changed.length > 0 && (
        <Notice>
          <AppText variant="label">{t('monthly.save.changed')}</AppText>
          {dates(changed)}
        </Notice>
      )}
      {gaps.length > 0 && (
        <Notice tone="warning">
          <AppText variant="label">{t('monthly.save.gaps')}</AppText>
          {dates(gaps)}
        </Notice>
      )}
      <Button title={saving > 0 ? t('monthly.save', { count: saving }) : t('monthly.save.none')} loading={busy} onPress={() => onSave(choice)} />
    </Sheet>
  );
}
