import { useState } from 'react';
import { View } from 'react-native';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { showFailure } from '@/components/dialogs';
import { Notice } from '@/components/notice';
import type { PrayerEngine, Uuid } from '@/core/types';
import type { MasjidStore } from '@/data/contract';
import { useStore } from '@/hooks/store-provider';
import { useLocale } from '@/i18n';
import { spacing } from '@/theme';

export type Suggestion = ReturnType<PrayerEngine['suggestFixedIqama']>[number];

/** Asked, never applied by itself. Either answer means it is not asked again. */
export function SuggestionNotice({ masjidId, suggestion: { prayer, at, dates } }: { masjidId: Uuid; suggestion: Suggestion }) {
  const { t, formatTime } = useLocale();
  const store = useStore();
  const [busy, setBusy] = useState(false);
  const time = formatTime(at);
  const answer = (change: (s: MasjidStore) => Promise<void>) => {
    setBusy(true);
    change(store).catch(() => showFailure(t, 'save')).finally(() => setBusy(false));
  };
  return (
    <Notice>
      <AppText>{t('iqama.suggest', { field: t(`field.${prayer}Iqama`), time, count: dates.length })}</AppText>
      <AppText variant="label" tone="muted">{t('iqama.suggest.detail')}</AppText>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, paddingTop: spacing.sm }}>
        <Button compact variant="secondary" title={t('iqama.suggest.use', { time })} disabled={busy} onPress={() => answer((s) => s.setIqamaRule(masjidId, prayer, { kind: 'fixed', at }))} />
        <Button variant="quiet" title={t('iqama.suggest.dismiss')} disabled={busy} onPress={() => answer((s) => s.dismissIqamaSuggestion(masjidId, prayer))} />
      </View>
    </Notice>
  );
}
