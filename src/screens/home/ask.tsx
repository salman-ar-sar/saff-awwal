import { router } from 'expo-router';
import { View } from 'react-native';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import type { Next } from '@/core/next';
import { useLocale } from '@/i18n';
import { spacing } from '@/theme';

import type { Home } from './use-home';

/** Nothing to lead with. It asks, and never fills the space with a time of its own. */
export function AskForTimes({ next, home }: { next: Extract<Next, { kind: 'ask' }>; home: Home }) {
  const { t, formatDate, formatDay } = useLocale();
  const { copy, masjid } = home;
  const open = (params: { copy?: string }) =>
    router.push({ pathname: '/masjid/[id]/timetable', params: { id: masjid.id, date: next.date, ...params } });
  return (
    <View style={{ gap: spacing.xl, paddingTop: spacing.xl }}>
      <View style={{ gap: spacing.sm }}>
        <AppText variant="hero" tone="onCarpet">{t(`home.empty.${next.for}`)}</AppText>
        <AppText tone="onCarpet">{t('home.empty.body')}</AppText>
      </View>
      <View style={{ gap: 10 }}>
        <Button variant="light" title={t(`home.add.${next.for}`)} onPress={() => open({})} />
        <Button variant="glass" title={t('scan.title')} onPress={() => router.push({ pathname: '/masjid/[id]/scan', params: { id: masjid.id, date: next.date } })} />
        <Button variant="glass" title={t('monthly.title')} onPress={() => router.push({ pathname: '/masjid/[id]/monthly', params: { id: masjid.id } })} />
        {copy && (
          <Button
            variant="glass" title={t('home.copy', { date: formatDay(copy.date) })} accessibilityLabel={t('home.copy', { date: formatDate(copy.date) })}
            onPress={() => open({ copy: copy.date })}
          />
        )}
      </View>
      {masjid.latitude === null && (
        <View style={{ gap: spacing.sm }}>
          <AppText variant="label" tone="onCarpetSoft">{t('home.hint.location')}</AppText>
          <Button
            variant="glass" compact title={t('home.hint.location.action')} style={{ alignSelf: 'flex-start' }}
            onPress={() => router.push({ pathname: '/masjid/[id]/edit', params: { id: masjid.id } })}
          />
        </View>
      )}
    </View>
  );
}
