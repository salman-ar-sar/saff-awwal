import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { confirm, showFailure } from '@/components/dialogs';
import { Notice } from '@/components/notice';
import type { Uuid } from '@/core/types';
import { useStore } from '@/hooks/store-provider';
import { useLocale } from '@/i18n';
import { spacing } from '@/theme';

import { readDraft } from './draft';
import { useMonthName } from './words';

interface Found { importId: Uuid; month: string | null; usable: boolean }

/** A timetable that was started and not finished. Looked for again whenever the screen comes back, because drafts announce no changes. */
export function UnfinishedTimetable({ masjidId, onContinue }: { masjidId: Uuid; onContinue: () => void }) {
  const { t } = useLocale();
  const monthName = useMonthName();
  const store = useStore();
  const [found, setFound] = useState<Found | null>(null);
  const look = useCallback(async () => {
    const draft = await store.getDraft(masjidId);
    const read = draft && readDraft(draft.payload, draft.photos);
    return draft && { importId: draft.importId, month: read?.month ?? null, usable: !!read };
  }, [store, masjidId]);
  useFocusEffect(useCallback(() => {
    let here = true;
    look().then((f) => here && setFound(f), () => here && setFound(null));
    return () => {
      here = false;
    };
  }, [look]));

  if (!found) return null;
  const { importId, month, usable } = found;
  const discard = () =>
    confirm({
      title: t('monthly.discard.title'), body: t('monthly.discard.body'), destructive: true, confirm: t('monthly.discard'), cancel: t('action.cancel'),
      onConfirm: () => void store.deleteDraft(importId).then(look).then(setFound, () => showFailure(t, 'delete')),
    });
  return (
    <Notice tone={usable ? 'info' : 'warning'} title={usable && month ? t('monthly.unfinished.month', { month: monthName(month) }) : t(usable ? 'monthly.unfinished' : 'monthly.damaged')}>
      <AppText variant="label">{t(usable ? 'monthly.unfinished.body' : 'monthly.damaged.body')}</AppText>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, paddingTop: spacing.sm }}>
        {usable && <Button compact variant="secondary" title={t('monthly.continue')} onPress={onContinue} />}
        <Button compact variant="danger" title={t('monthly.discard')} onPress={discard} />
      </View>
    </Notice>
  );
}
