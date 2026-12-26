import { router } from 'expo-router';
import { View } from 'react-native';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { EmptyState } from '@/components/empty-state';
import { ListRow } from '@/components/list-row';
import { Notice } from '@/components/notice';
import { QueryView } from '@/components/query-view';
import { Screen } from '@/components/screen';
import type { Masjid, RamadanSettings } from '@/data/contract';
import { useStoreQuery } from '@/hooks/store-provider';
import { useMasjidName } from '@/hooks/use-masjid-name';
import { useLocale } from '@/i18n';
import { spacing } from '@/theme';

import { DUA_ARABIC, DUA_ENGLISH } from './dua';
import { Month } from './month';
import { NextLine } from './next-event';
import { TodayCard } from './today-card';
import { ramadanOf, useRamadan } from './use-ramadan';

/** For the masjid in use, which the store lists first. */
export function RamadanScreen() {
  const { t } = useLocale();
  const query = useStoreQuery('ramadan:masjid', async (s) => {
    const [masjid = null] = await s.listMasjids();
    return masjid && { masjid, prefs: await s.ramadanPrefs(masjid.id) };
  });
  if (query.status !== 'ready') return <Screen title={t('ramadan.title')}><QueryView query={query}>{() => null}</QueryView></Screen>;
  if (query.data) return <Content {...query.data} />;
  return (
    <Screen title={t('ramadan.title')}>
      <EmptyState title={t('ramadan.noTimes.title')} body={t('welcome.body')}>
        <Button title={t('masjids.add')} onPress={() => router.push('/masjid/new')} />
      </EmptyState>
    </Screen>
  );
}

function Content({ masjid, prefs }: { masjid: Masjid; prefs: RamadanSettings }) {
  const { t } = useLocale();
  const name = useMasjidName()(masjid);
  const query = useRamadan(masjid);
  return (
    <Screen title={t('ramadan.title')}>
      <QueryView query={query}>
        {(ramadan) => {
          const { active, preview, day, today, next } = ramadan;
          const month = ramadanOf(today, masjid.hijriOffset);
          const shown = (active || preview) && !!month;
          const nothing = masjid.latitude === null && !day.adhan.fajr && !day.adhan.maghrib;
          const params = { id: masjid.id };
          const ended = !!month && today > month.dates[month.dates.length - 1]!;
          return (
            <>
              <AppText tone="muted">{name}</AppText>
              {!month && <Notice>{t('ramadan.outOfRange')}</Notice>}
              {nothing && (
                <Notice title={t('ramadan.noTimes.title')}>
                  <AppText variant="label">{t('ramadan.noTimes.body')}</AppText>
                  <Button title={t('home.add.today')} onPress={() => router.push({ pathname: '/masjid/[id]/timetable', params })} style={{ marginTop: spacing.sm }} />
                  <Button compact variant="secondary" title={t('qibla.noLocation.action')} onPress={() => router.push({ pathname: '/masjid/[id]/edit', params })} style={{ alignSelf: 'flex-start', marginTop: spacing.sm }} />
                </Notice>
              )}
              {shown && !nothing && (
                <>
                  {next && <NextLine next={next} today={today} />}
                  <TodayCard masjid={masjid} ramadan={ramadan} prefs={prefs} />
                </>
              )}
              {month && <Dua />}
              {month && (active || ended || !nothing) && <Month masjid={masjid} year={month.year} dates={month.dates} today={today} />}
              <Card divided>
                <ListRow title={t('ramadan.settings')} onPress={() => router.push({ pathname: '/masjid/[id]/ramadan', params })} />
              </Card>
            </>
          );
        }}
      </QueryView>
    </Screen>
  );
}

function Dua() {
  const { t, language } = useLocale();
  return (
    <View style={{ gap: spacing.sm }}>
      <AppText variant="heading">{t('ramadan.dua')}</AppText>
      <Card>
        <AppText variant="heading" accessibilityRole="text" accessibilityLanguage="ar" arabic selectable style={{ textAlign: 'center' }}>{DUA_ARABIC}</AppText>
        {language === 'en' && <AppText style={{ textAlign: 'center' }}>{DUA_ENGLISH}</AppText>}
        <AppText variant="label" tone="muted" style={{ textAlign: 'center' }}>{t('ramadan.dua.source')}</AppText>
      </Card>
    </View>
  );
}
