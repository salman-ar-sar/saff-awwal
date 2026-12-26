import { useState } from 'react';
import { View } from 'react-native';

import { hijriAt } from '@/core/hijri';
import type { EpochMs, HijriDate } from '@/core/types';
import { zone } from '@/core/zone';
import type { Masjid } from '@/data/contract';
import { useStore } from '@/hooks/store-provider';
import { useMasjidName } from '@/hooks/use-masjid-name';
import { useNow } from '@/hooks/use-now';
import { useLocale } from '@/i18n';
import { spacing } from '@/theme';

import { AppText } from './app-text';
import { Button } from './button';
import { ChoiceList } from './choice-list';
import { showFailure } from './dialogs';
import { Sheet } from './sheet';

const OFFSETS = ['-3', '-2', '-1', '0', '1', '2', '3'] as const;
export type HijriMonth = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12;

/** "16 Rajab 1448 AH". Null past the end of the table. */
export function useHijriText() {
  const { t } = useLocale();
  return (date: HijriDate | null) =>
    date && t('hijri.date', { day: date.day, month: t(`hijri.month.${date.month as HijriMonth}`), year: date.year });
}

export function useOffsetText() {
  const { t } = useLocale();
  return (offset: number) => (offset === 0 ? t('hijri.same') : t(offset > 0 ? 'hijri.ahead' : 'hijri.behind', { count: Math.abs(offset) }));
}

/** Today at the masjid by each offset. Without a Maghrib time it is the date of the daytime. */
function useTodayBy(masjid: Masjid, maghrib: EpochMs | null) {
  const now = useNow();
  const text = useHijriText();
  return (offset: number) =>
    text(hijriAt(zone.today(masjid.timezone, now), now, maghrib, { offset, advanceAtMaghrib: masjid.hijriAdvanceAtMaghrib }));
}

interface ChoicesProps { masjid: Masjid; offset: number; maghrib?: EpochMs | null; onChange: (offset: number) => void }

/** Each choice shows today's date by it, so the masjid's own calendar settles which is right. */
export function HijriOffsetChoices({ masjid, offset, maghrib = null, onChange }: ChoicesProps) {
  const { t } = useLocale();
  const dated = useTodayBy(masjid, maghrib);
  const name = useOffsetText();
  return (
    <ChoiceList
      label={t('hijri.title')} value={String(offset) as (typeof OFFSETS)[number]}
      choices={OFFSETS.map((value) => ({ value, label: name(Number(value)), detail: dated(Number(value)) }))}
      onChange={(value) => onChange(Number(value))}
    />
  );
}

/** The quick way to put the Hijri date right, from wherever it is shown. */
export function HijriSheet({ masjid, maghrib = null, onClose }: { masjid: Masjid; maghrib?: EpochMs | null; onClose: () => void }) {
  const { t } = useLocale();
  const store = useStore();
  const name = useMasjidName()(masjid);
  const offsetText = useOffsetText();
  const [offset, setOffset] = useState(masjid.hijriOffset);
  const [busy, setBusy] = useState(false);
  const today = useTodayBy(masjid, maghrib)(offset);
  const save = async () => {
    setBusy(true);
    try {
      await store.setHijri(masjid.id, { offset, advanceAtMaghrib: masjid.hijriAdvanceAtMaghrib });
      onClose();
    } catch {
      setBusy(false);
      showFailure(t, 'save');
    }
  };
  return (
    <Sheet visible title={t('hijri.title')} onClose={onClose} locked={busy}>
      {today && (
        <View accessible accessibilityLiveRegion="polite" accessibilityLabel={`${t('hijri.sheet.today')} ${today}`}>
          <AppText variant="label" tone="muted">{t('hijri.sheet.today')}</AppText>
          <AppText variant="lead">{today}</AppText>
        </View>
      )}
      <AppText variant="label">{t('hijri.sheet.body', { name })}</AppText>
      {masjid.hijriOffset !== 0 && <AppText variant="label" tone="muted">{t('hijri.sheet.changed', { offset: offsetText(masjid.hijriOffset) })}</AppText>}
      <HijriOffsetChoices masjid={masjid} offset={offset} maghrib={maghrib} onChange={setOffset} />
      <View style={{ gap: spacing.sm }}>
        <Button title={t('action.save')} loading={busy} onPress={save} />
        <Button variant="secondary" compact title={t('hijri.sheet.reset')} disabled={offset === 0 || busy} onPress={() => setOffset(0)} style={{ alignSelf: 'center' }} />
      </View>
    </Sheet>
  );
}
