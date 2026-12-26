import { useState } from 'react';
import { View } from 'react-native';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { ChoiceList } from '@/components/choice-list';
import { showFailure } from '@/components/dialogs';
import { Notice } from '@/components/notice';
import { Screen } from '@/components/screen';
import { Sheet } from '@/components/sheet';
import { SwitchRow } from '@/components/switch-row';
import { guessColumns, type BlockMonths } from '@/core/monthly';
import type { ServiceDate } from '@/core/types';
import type { Photo } from '@/data/photos';
import { useLocale } from '@/i18n';
import { PhotoPreview } from '@/screens/scan/photo-view';
import type { MasjidTimes } from '@/services/resolved-days';
import { spacing } from '@/theme';

import type { DraftPage } from './draft';
import { chooseMonth, guessMonths, monthsAround, monthsOf, type BlockChoice } from './months';
import { PhotoArea } from './photo-parts';
import { firstLook } from './second-look';
import { useMonthName } from './words';

interface MonthStepProps {
  pages: readonly DraftPage[];
  photos: readonly Photo[];
  /** Confirmed before, when it is being changed. */
  month: string | null;
  months: BlockMonths | undefined;
  times: MasjidTimes;
  today: ServiceDate;
  onConfirm: (month: string, months?: BlockMonths) => Promise<void>;
}

/** The page may name the month, or the sun may give it away, but the user has the last word. Every choice says its year. */
export function MonthStep({ pages, photos, month, months, times, today, onConfirm }: MonthStepProps) {
  const { t } = useLocale();
  const monthName = useMonthName();
  const [named] = useState(() => guessColumns(firstLook(pages), today).months);
  const [guess] = useState(() => guessMonths(firstLook(pages), named, times, today));
  const { blocks } = guess;
  const several = blocks.length > 0;
  const [all, setAll] = useState((): BlockChoice[] => {
    if (!several) return [{ month: month ?? guess.months?.[0] ?? null, wanted: true }];
    if (months) return blocks.map((b, i) => ({ month: months[b.key] ?? guess.months?.[i] ?? null, wanted: months[b.key] != null }));
    const suggested = blocks.map((_, i): BlockChoice => ({ month: guess.months?.[i] ?? null, wanted: true }));
    // Months that are over are left out at first, unless there are no others.
    const ahead = suggested.some((c) => c.month !== null && c.month >= today.slice(0, 7));
    return suggested.map((c) => ({ ...c, wanted: !ahead || c.month === null || c.month >= today.slice(0, 7) }));
  });
  const [choosing, setChoosing] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  const onPage = several ? [] : named.map((m) => m.month);
  const others = [...new Set([...(month ? [month] : []), ...monthsAround(today)])].filter((m) => !onPage.includes(m)).sort();
  const choices = [...onPage, ...others].map((m) => ({ value: m, label: monthName(m), detail: onPage.includes(m) ? t('monthly.month.onPage') : null }));
  const wanted = all.filter((c) => c.wanted);
  const ready = wanted.length > 0 && wanted.every((c) => c.month !== null);
  const save = async () => {
    if (!ready) return;
    setBusy(true);
    try {
      await onConfirm(wanted[0]!.month!, several ? monthsOf(blocks, all) : undefined);
    } catch {
      showFailure(t, 'save');
    } finally {
      setBusy(false);
    }
  };
  const footer = <Button title={t('monthly.next')} disabled={!ready} loading={busy} onPress={save} />;
  const suggested = guess.bySun && <Notice>{t('monthly.months.suggested')}</Notice>;

  if (!several) {
    return (
      <Screen title={t('monthly.month.title')} footer={footer}>
        <View style={{ gap: spacing.lg }}>
          {suggested || (onPage.length === 0 && <Notice tone="warning">{t('monthly.month.unnamed')}</Notice>)}
          <AppText>{t('monthly.month.body')}</AppText>
          {photos.map((p, n) => <PhotoPreview key={p.uri} uri={p.uri} height={160} label={t('monthly.page', { page: n + 1 })} />)}
          <ChoiceList label={t('monthly.month.title')} value={all[0]!.month} onChange={(m) => setAll([{ month: m, wanted: true }])} choices={choices} />
        </View>
      </Screen>
    );
  }
  return (
    <Screen title={t('monthly.months.title')} footer={footer}>
      <View style={{ gap: spacing.lg }}>
        {suggested}
        <AppText>{t('monthly.months.body')}</AppText>
        {blocks.map((b, i) => {
          const { month: own, wanted: used } = all[i]!;
          const days = t('monthly.months.days', { from: b.from, to: b.to });
          return (
            <Card key={b.key}>
              <View style={{ gap: spacing.md }}>
                <PhotoArea photo={photos[b.page]!} box={b.box} label={t('monthly.months.photo')} />
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm }}>
                  <View>
                    {own !== null && <AppText variant="heading" tone={used ? 'default' : 'muted'}>{monthName(own)}</AppText>}
                    <AppText variant="label" tone="muted">{days}</AppText>
                  </View>
                  <Button
                    compact variant="secondary" title={t(own === null ? 'monthly.months.choose' : 'monthly.month.change')}
                    accessibilityLabel={`${t(own === null ? 'monthly.months.choose' : 'monthly.month.change')}, ${own === null ? days : monthName(own)}`}
                    onPress={() => setChoosing(i)}
                  />
                </View>
                {own !== null && (
                  <View style={{ marginHorizontal: -spacing.lg, marginBottom: -spacing.md }}>
                    <SwitchRow
                      title={t('monthly.months.include')} detail={own < today.slice(0, 7) ? t('monthly.months.past') : undefined}
                      value={used} onChange={(on) => setAll(all.map((c, n) => (n === i ? { ...c, wanted: on } : c)))}
                    />
                  </View>
                )}
              </View>
            </Card>
          );
        })}
      </View>
      {choosing !== null && (
        <Sheet visible title={t('monthly.month.title')} onClose={() => setChoosing(null)}>
          <ChoiceList
            label={t('monthly.month.title')} value={all[choosing]!.month} choices={choices}
            onChange={(m) => {
              setAll(chooseMonth(all, choosing, m, today));
              setChoosing(null);
            }}
          />
        </Sheet>
      )}
    </Screen>
  );
}
