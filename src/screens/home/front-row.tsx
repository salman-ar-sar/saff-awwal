import { Platform, ScrollView, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/components/app-text';
import { Badge } from '@/components/badge';
import { Carpet } from '@/components/carpet';
import { DayTable } from '@/components/day-table';
import { FadeIn } from '@/components/fade-in';
import { litPlaces, SaffRow } from '@/components/saff-row';
import { ANDROID_TAB_BAR, useBottomInset, useSideInsets } from '@/components/screen';
import { useStackedTimes } from '@/components/times-table';
import type { Next } from '@/core/next';
import type { Masjid } from '@/data/contract';
import { useLocale } from '@/i18n';
import { maxWidth, spacing, useColors } from '@/theme';

import { AskForTimes } from './ask';
import { DayHeading } from './day-heading';
import { DayNotes } from './day-notes';
import { HomeExtras } from './extras';
import { HomeHeader } from './header';
import type { Home } from './use-home';
import { momentKey, useCountdown, useSkips, useSpokenNext } from './words';

/** Less than this between the status bar and the tab bar, and the table would start out of sight. */
const SHORT = 660;

/** Home: the next time on the masjid's carpet, large, with the day below it. */
export function FrontRowHome({ home, masjids }: { home: Home; masjids: [Masjid, ...Masjid[]] }) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const side = useSideInsets();
  const bottom = useBottomInset(true);
  const stacked = useStackedTimes();
  const { next } = home;
  const short = stacked || height - insets.top - insets.bottom - (Platform.OS === 'android' ? ANDROID_TAB_BAR : 0) < SHORT;
  const lit = next.kind === 'next' && next.filling ? litPlaces(next.filling.elapsed, next.filling.gap) : 0;
  const column = { width: '100%', maxWidth, alignSelf: 'center' } as const;

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScrollView contentInsetAdjustmentBehavior="never" contentContainerStyle={{ paddingBottom: spacing.xl + bottom }}>
        {/* More carpet above, for when the page is pulled down. */}
        <View style={{ position: 'absolute', top: -1000, height: 1000, start: 0, end: 0, backgroundColor: colors.carpetTop }} />
        <Carpet style={{ paddingTop: insets.top }}>
          <View style={{ ...side, ...column }}>
            <HomeHeader masjids={masjids} />
            {next.kind === 'next' ? <NextTime next={next} short={short} /> : <AskForTimes next={next} home={home} />}
          </View>
          <SaffRow lit={lit} short={short} />
        </Carpet>
        <View style={column}>
          <View style={{ ...side, paddingTop: spacing.lg, paddingBottom: spacing.md }}><DayHeading masjid={home.masjid} day={home.day} saved={home.saved} hijri={home.hijri} maghrib={home.todayMaghrib} /></View>
          <View style={{ marginHorizontal: side.paddingHorizontal - spacing.edge }}>
            <DayTable day={home.day} next={next.kind === 'next' ? next.moment.field : null} isPast={home.isPast} />
          </View>
          <View style={{ ...side, paddingTop: spacing.lg, gap: spacing.md }}>
            <DayNotes day={home.day} />
            <HomeExtras home={home} />
          </View>
        </View>
      </ScrollView>
      {/* Keeps the clock and battery readable once the page has scrolled under them. */}
      <View pointerEvents="none" style={{ position: 'absolute', top: 0, start: 0, end: 0, height: insets.top, backgroundColor: colors.carpetTop }} />
    </View>
  );
}

function NextTime({ next, short }: { next: Extract<Next, { kind: 'next' }>; short: boolean }) {
  const { t, language, boardTime } = useLocale();
  const colors = useColors();
  const countdown = useCountdown();
  const spoken = useSpokenNext()(next);
  const { moment, when, minutes } = next;
  const skipped = useSkips()(next.skips);
  const { estimated } = moment;
  const tone = estimated ? 'onCarpetEstimate' : 'onCarpet';
  // An unusual AM or PM stands beside the number, small enough to leave it alone.
  const [time, period] = boardTime(moment.field, moment.at).split(' ');
  return (
    <FadeIn of={momentKey(moment)}>
      <View accessible accessibilityRole="header" accessibilityLabel={spoken} style={{ paddingTop: short ? spacing.xs : spacing.lg }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 11, rowGap: spacing.xs }}>
          <AppText variant="lead" tone="onCarpet">{t(`field.${moment.field}`)}</AppText>
          {estimated && <Badge tone="onCarpetEstimate" label={t('time.estimate')} />}
          {when === 'tomorrow' && <AppText variant="lead" tone="onCarpetSoft" style={{ fontWeight: '400' }}>{t('home.tomorrow')}</AppText>}
        </View>
        {/* Clock digits run left to right in Arabic too, and the number starts where the words do. */}
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm, marginStart: -4 }}>
          <View style={{ flexShrink: 1, direction: 'ltr' }}>
            <AppText variant={short ? 'clockShort' : 'clock'} tone={tone} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.5} allowFontScaling={false}>
              {time}
            </AppText>
            {estimated && <View style={{ borderBottomWidth: 3, borderStyle: 'dashed', borderColor: colors.onCarpetEstimate, marginTop: -8, marginBottom: 5 }} />}
          </View>
          {period && <AppText variant="lead" tone={tone} maxFontSizeMultiplier={1.3} style={{ paddingBottom: short ? 14 : 18 }}>{period}</AppText>}
        </View>
        <AppText variant="countdown" tone="onCarpetSoft" style={{ minHeight: language === 'ar' ? 38 : 30 }}>{countdown(minutes, estimated)}</AppText>
        {skipped && <AppText variant="label" tone="onCarpetSoft">{skipped}</AppText>}
      </View>
    </FadeIn>
  );
}
