import { View } from 'react-native';

import { AppText } from '@/components/app-text';
import type { DayField } from '@/core/next';
import type { ServiceDate, WallMinutes } from '@/core/types';
import { useLocale } from '@/i18n';
import { PRAYERS } from '@/screens/editor/draft';

/** Iqamas the app would add to a day, and the Adhans they follow. */
export interface Filled {
  date: ServiceDate;
  adhan: Partial<Record<DayField, WallMinutes>>;
  times: Partial<Record<DayField, { at: WallMinutes; from: ServiceDate[] }>>;
}

const range = (of: number[]) => {
  const [low, high] = [Math.min(...of), Math.max(...of)];
  return low === high ? String(low) : `${low}–${high}`;
};

/** What is about to be added to many days, short enough to compare with what the masjid does. */
export function Gaps({ days }: { days: readonly Filled[] }) {
  const { t, list, formatDate, formatTime } = useLocale();
  const from = [...new Set(days.flatMap(({ times }) => Object.values(times).flatMap((x) => x.from)))].sort() as ServiceDate[];
  const lines = PRAYERS.flatMap((p) => {
    const all = days.flatMap(({ date, adhan, times }) => {
      const time = times[`${p}Iqama`], start = adhan[p];
      return time && start !== undefined ? [{ at: time.at, gap: time.at - start, kept: time.from.includes(date) }] : [];
    });
    // A day that was saved before keeps its own Iqama. After an Adhan printed elsewhere, that would look like a gap nobody uses.
    const added = all.filter((x) => !x.kept), own = added.length > 0 ? added : all;
    if (own.length === 0) return [];
    const fixed = own.length > 1 && own.every((x) => x.at === own[0]!.at) && own.some((x) => x.gap !== own[0]!.gap);
    const prayer = t(`prayer.${p}`);
    return fixed ? t('monthly.iqama.fixed', { prayer, time: formatTime(own[0]!.at) })
      : t('monthly.iqama.gap', { prayer, gap: t('time.gap', { count: range(own.map((x) => x.gap)) }) });
  });
  const khutbah = [...new Set(days.flatMap(({ times }) => times.khutbah?.at ?? []))].sort((a, b) => a - b);
  return (
    <>
      <AppText variant="label">{from.length > 0 && from.length <= 2 ? t('monthly.iqama.from', { dates: list(from.map(formatDate)) }) : t('monthly.iqama.rule')}</AppText>
      <View>
        {lines.map((x) => <AppText key={x} variant="label">{x}</AppText>)}
        {khutbah.length > 0 && <AppText variant="label">{t('monthly.iqama.fixed', { prayer: t('field.khutbah'), time: list(khutbah.map(formatTime)) })}</AppText>}
      </View>
      <AppText variant="label">{t('monthly.iqama.check')}</AppText>
    </>
  );
}
