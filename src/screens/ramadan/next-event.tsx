import { View } from 'react-native';

import { AppText } from '@/components/app-text';
import { useTimeLabel } from '@/components/time-cell';
import { useLocale } from '@/i18n';
import { useCountdown } from '@/screens/home/words';

import type { NextEvent } from './use-ramadan';

/** What is next, how long until it, and when. Read as one phrase. */
export function NextLine({ next, today }: { next: NextEvent; today: string }) {
  const { t, list, formatTime } = useLocale();
  const countdown = useCountdown();
  const label = useTimeLabel();
  const what = t(next.kind === 'suhoor' ? 'ramadan.suhoor' : 'ramadan.iftar');
  const at = t(next.date > today ? 'home.tomorrowAt' : 'home.at');
  const left = countdown(next.minutes, next.estimated);
  const tone = next.estimated ? 'estimate' : 'default';
  return (
    <View accessible accessibilityLabel={list([label({ label: what, value: next.time.at, estimated: next.estimated }), next.date > today && t('home.tomorrow'), left])}>
      <AppText variant="bodyStrong">{what}</AppText>
      <AppText variant="title" accessibilityRole="text" tone={tone}>{left}</AppText>
      <AppText variant="label" tone={next.estimated ? 'estimate' : 'muted'}>
        {`${at} ${formatTime(next.time.at)}${next.estimated ? `${t('list.separator')}${t('time.estimate')}` : ''}`}
      </AppText>
    </View>
  );
}
