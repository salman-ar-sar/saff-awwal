import { useState } from 'react';
import { Platform, ScrollView, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/components/app-text';
import { Badge } from '@/components/badge';
import { Column, minutesBetween, SmallTime, StackedLine, TimeText } from '@/components/day-table';
import { FadeIn } from '@/components/fade-in';
import { ANDROID_TAB_BAR, useBottomInset, useSideInsets } from '@/components/screen';
import { useFiguresWidth, useTimeNote } from '@/components/time-cell';
import { useStackedTimes } from '@/components/times-table';
import { dayScale, hourBlocks, type DayLineRow } from '@/core/day-line';
import { isGuess, type Next } from '@/core/next';
import type { Prayer, ResolvedDay, Timed } from '@/core/types';
import { zone } from '@/core/zone';
import type { Masjid } from '@/data/contract';
import { useLocale } from '@/i18n';
import { maxWidth, spacing, useColors } from '@/theme';

import { AskForTimes } from './ask';
import { DayHeading } from './day-heading';
import { DayNotes } from './day-notes';
import { HomeExtras } from './extras';
import { HomeHeader } from './header';
import { rowsOf, unplaced, type Row } from './rows';
import { Runner } from './runner';
import type { Home } from './use-home';
import { momentKey, useCountdown, useSkips, useSpokenNext } from './words';

const hidden = { accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' } as const;
const ROW = 36;
/** One more small line in a row: the word Estimate, or an unusual AM or PM. */
const LINE = 15;
/** A row's box starts this far above its Adhan, so the words sit level with the bar. */
const RISE = 14;
const START = 16;
const CORNER = 24;
/** Below the last row, inside the runner's faded end. */
const FOOT = 70;

/** The rows with one time, and what they are called. */
const SINGLE = { sunrise: 'prayer.sunrise', khutbah: 'field.khutbah.short', jumuahSalah: 'field.jumuahSalah.short' } as const;
const hasIqama = (row: Row): row is Row & { field: Prayer } => !(row.field in SINGLE);

/** Home's second view: the day down the side of the carpet, to scale, with the light at the present minute. */
export function DayLineHome({ home, masjids }: { home: Home; masjids: [Masjid, ...Masjid[]] }) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { width, height, fontScale } = useWindowDimensions();
  const side = useSideInsets();
  const bottom = useBottomInset(true);
  const stacked = useStackedTimes();
  const figures = useFiguresWidth('time');
  const { t } = useLocale();
  const note = useTimeNote();
  const { next, masjid, day } = home;
  const { timezone } = masjid;

  // What is measured once drawn, starting from what it comes to at normal size.
  const [viewport, setViewport] = useState(height - (Platform.OS === 'android' ? ANDROID_TAB_BAR + insets.bottom : 0));
  const [headerHeight, setHeaderHeight] = useState(insets.top + 160);
  const [dateHeight, setDateHeight] = useState(Math.round(81 * fontScale));
  const [measured, setMeasured] = useState<Partial<Record<DayLineRow['field'], number>>>({});

  const narrow = width < 390;
  const gap = narrow ? 8 : 14;
  const run = (stacked ? 60 : narrow ? 44 : 52) + side.paddingHorizontal - spacing.edge;
  const room = Math.min(width - run, maxWidth) - START - side.paddingHorizontal;
  // "Maghrib" and "Estimate" side by side, at this size. Where they do not fit, the word goes under the name.
  const beside = room >= 128 * fontScale + 2 * (figures + gap);

  const rows = rowsOf(day);
  const missing = unplaced(day);
  const times = rows.map((row) => row.at);
  const need = (row: Row) => {
    if (stacked) return measured[row.field] ?? (hasIqama(row) ? 164 : 62);
    const notes = hasIqama(row) ? [note(row.field, row.at), note(`${row.field}Iqama`, row.iqama)] : [];
    return ROW * Math.max(1, fontScale) + (notes.some(Boolean) || ((row.estimated || isGuess(row.iqamaTime)) && !beside) ? LINE * fontScale : 0);
  };
  const needs = rows.map(need);
  const last = needs[needs.length - 1] ?? ROW;
  const above = dateHeight + (stacked ? RISE + spacing.sm : 30);
  const scale = dayScale(times, needs, viewport - headerHeight - above - last - bottom);
  const blocks = hourBlocks(times, scale, above, FOOT);
  const now = zone.toWall(day.date, home.now, timezone);
  const leading = next.kind === 'next' ? next.moment.field : null;

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScrollView
        contentInsetAdjustmentBehavior="never"
        onLayout={(e) => setViewport(e.nativeEvent.layout.height)}
        contentContainerStyle={{ flexGrow: 1 }}
      >
        <View style={{ position: 'absolute', top: -1000, height: 1000, start: 0, end: 0, backgroundColor: colors.carpetTop }} />
        <View
          style={{
            flexGrow: 1, backgroundColor: colors.carpetTop,
            backgroundImage: `linear-gradient(${colors.carpetTop}, ${colors.carpetBottom} ${Math.round(headerHeight)}px, ${colors.carpetTop})`,
          }}
        >
          <View onLayout={(e) => setHeaderHeight(e.nativeEvent.layout.height)} style={{ ...side, paddingTop: insets.top, paddingBottom: spacing.xl }}>
            <HomeHeader masjids={masjids} />
            {next.kind === 'next' ? <NextIn next={next} /> : <AskForTimes next={next} home={home} />}
          </View>
          <View style={{ flexGrow: 1 }}>
            <View style={{ flexGrow: 1, marginStart: run, backgroundColor: colors.background, borderTopStartRadius: CORNER, paddingBottom: bottom }}>
              <View
                onLayout={(e) => setDateHeight(e.nativeEvent.layout.height)}
                style={{ maxWidth, paddingTop: RISE, paddingStart: START, paddingEnd: side.paddingHorizontal, gap: 6 }}
              >
                <DayHeading masjid={masjid} day={day} saved={home.saved} hijri={home.hijri} maghrib={home.todayMaghrib} />
                {!stacked && (
                  <View {...hidden} style={{ flexDirection: 'row', justifyContent: 'flex-end', gap }}>
                    {[t('column.adhan'), t('column.iqama')].map((heading) => (
                      <Column key={heading} width={figures}><AppText variant="caption" tone="muted" numberOfLines={1}>{heading}</AppText></Column>
                    ))}
                  </View>
                )}
              </View>
              <View style={{ height: above - dateHeight + scale.height + last }}>
                {rows.map((row, i) => (
                  <DayRow
                    key={row.field} row={row} day={day} gap={gap} beside={beside} end={side.paddingHorizontal}
                    isNext={leading === row.field || leading === `${row.field}Iqama`} past={home.isPast(row.iqamaTime ?? row.time)}
                    top={above - dateHeight + scale.rows[i]! - RISE} minHeight={needs[i]! + 4}
                    onHeight={(h) => stacked && setMeasured((m) => (m[row.field] === h ? m : { ...m, [row.field]: h }))}
                  />
                ))}
              </View>
              <View style={{ maxWidth, paddingStart: START, paddingEnd: side.paddingHorizontal, paddingTop: spacing.lg, gap: spacing.md }}>
                {missing.map((p) => <MissingRow key={p} prayer={p} iqama={day.iqama[p]} gap={gap} />)}
                <DayNotes day={day} />
                <HomeExtras home={home} />
              </View>
            </View>
            <Runner rows={rows} scale={scale} blocks={blocks} now={now} width={run} top={above} />
          </View>
        </View>
      </ScrollView>
      <View pointerEvents="none" style={{ position: 'absolute', top: 0, start: 0, end: 0, height: insets.top, backgroundColor: colors.carpetTop }} />
    </View>
  );
}

function NextIn({ next }: { next: Extract<Next, { kind: 'next' }> }) {
  const { t, boardTime } = useLocale();
  const colors = useColors();
  const countdown = useCountdown();
  const spoken = useSpokenNext()(next);
  const { moment, when, minutes } = next;
  const skipped = useSkips()(next.skips);
  const { estimated } = moment;
  const tone = estimated ? 'onCarpetEstimate' : 'onCarpet';
  const dashes = (width: number) => estimated && <View style={{ borderBottomWidth: width, borderStyle: 'dashed', borderColor: colors.onCarpetEstimate }} />;
  return (
    <FadeIn of={momentKey(moment)}>
      <View accessible accessibilityRole="header" accessibilityLabel={spoken} style={{ paddingTop: spacing.sm, gap: 2 }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 7 }}>
          <AppText variant="lead" tone="onCarpet">
            {t(`field.${moment.field}`)} <AppText variant="lead" tone="onCarpet" style={{ fontWeight: '500' }}>{t(when === 'tomorrow' ? 'home.tomorrowAt' : 'home.at')}</AppText>
          </AppText>
          <View><AppText variant="lead" tone={tone} style={{ fontVariant: ['tabular-nums'] }}>{boardTime(moment.field, moment.at)}</AppText>{dashes(2)}</View>
          {estimated && <Badge tone="onCarpetEstimate" label={t('time.estimate')} />}
        </View>
        <View style={{ alignSelf: 'flex-start', maxWidth: '100%' }}>
          <AppText variant="countdownLarge" tone={tone} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.5} maxFontSizeMultiplier={1.2}>{countdown(minutes, estimated)}</AppText>
          {dashes(3)}
        </View>
        {skipped && <AppText variant="label" tone="onCarpetSoft">{skipped}</AppText>}
      </View>
    </FadeIn>
  );
}

/** A prayer the sun gives no time for has no place on the line, so it stands below it. */
function MissingRow({ prayer, iqama, gap }: { prayer: Prayer; iqama: Timed | null; gap: number }) {
  const { t } = useLocale();
  const stacked = useStackedTimes();
  const adhanTime = <TimeText field={prayer} label={t(`field.${prayer}`)} value={undefined} past />;
  const iqamaTime = <TimeText field={`${prayer}Iqama`} strong label={t(`field.${prayer}Iqama`)} value={iqama?.at} estimated={isGuess(iqama)} past={false} />;
  return stacked ? (
    <View style={{ gap: spacing.xs }}>
      <AppText variant="heading">{t(`prayer.${prayer}`)}</AppText>
      <StackedLine heading={t('column.adhan')}>{adhanTime}</StackedLine>
      <StackedLine heading={t('column.iqama')}>{iqamaTime}</StackedLine>
    </View>
  ) : (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap }}>
      <AppText variant="name" tone="muted" numberOfLines={1} style={{ flex: 1 }}>{t(`prayer.${prayer}`)}</AppText>
      {adhanTime}
      {iqamaTime}
    </View>
  );
}

interface RowProps {
  row: Row; day: ResolvedDay; isNext: boolean; past: boolean;
  gap: number; beside: boolean; end: number; top: number; minHeight: number; onHeight: (height: number) => void;
}

function DayRow({ row, day, isNext, past: over, gap, beside, end, top, minHeight, onHeight }: RowProps) {
  const { t } = useLocale();
  const colors = useColors();
  const stacked = useStackedTimes();
  const past = over && !isNext;
  const guessed = row.estimated || isGuess(row.iqamaTime);
  const word = guessed && <AppText variant={beside ? 'caption' : 'mark'} tone="estimate" numberOfLines={1} {...hidden} style={{ fontWeight: '600' }}>{t('time.estimate')}</AppText>;
  const box = {
    position: 'absolute', top, start: 0, end: 0, paddingStart: START, paddingEnd: end, backgroundColor: isNext ? colors.band : undefined,
  } as const;
  // Above the page's own reading width the band still runs to the edge, and the times stay near the names.
  const inner = { maxWidth: maxWidth - START - end, width: '100%' } as const;

  if (!hasIqama(row)) {
    const { at } = row;
    const field = row.field as keyof typeof SINGLE;
    const from = field === 'jumuahSalah' ? minutesBetween(day.jumuah?.khutbah, row.time) : null;
    return (
      <View onLayout={(e) => onHeight(e.nativeEvent.layout.height)} style={[box, { minHeight, justifyContent: 'center', paddingVertical: stacked ? spacing.sm : 0 }]}>
        <View style={[inner, { flexDirection: 'row', alignItems: 'center', columnGap: spacing.sm, justifyContent: stacked ? 'space-between' : 'flex-start' }]}>
          <AppText variant="label" tone={isNext ? 'default' : 'muted'} {...hidden}>{t(SINGLE[field])}</AppText>
          <SmallTime small={!stacked} field={field} label={t(`field.${field}`)} value={at} estimated={row.estimated} strong={isNext} gap={from} />
          {word}
        </View>
      </View>
    );
  }

  const { field, iqama } = row;
  const from = minutesBetween(row.time, row.iqamaTime);
  const adhanTime = <TimeText field={field} label={t(`field.${field}`)} value={row.at} estimated={row.estimated} boxed={stacked} past={past} />;
  const iqamaTime = <TimeText field={`${field}Iqama`} strong label={t(`field.${field}Iqama`)} value={iqama} estimated={isGuess(row.iqamaTime)} boxed={stacked} past={past} gap={from} />;
  if (stacked) {
    return (
      <View onLayout={(e) => onHeight(e.nativeEvent.layout.height)} style={[box, { paddingTop: spacing.sm, paddingBottom: spacing.md }]}>
        <View style={[inner, { gap: spacing.xs }]}>
          <AppText variant="heading">{t(`prayer.${field}`)}</AppText>
          <StackedLine heading={t('column.adhan')}>{adhanTime}</StackedLine>
          <StackedLine heading={t('column.iqama')}>{iqamaTime}</StackedLine>
        </View>
      </View>
    );
  }
  return (
    <View style={[box, { minHeight, justifyContent: 'center' }]}>
      <View style={[inner, { flexDirection: 'row', alignItems: 'center', gap }]}>
        <View style={{ flex: 1, flexDirection: beside ? 'row' : 'column', alignItems: beside ? 'center' : 'flex-start', columnGap: spacing.sm }}>
          <AppText variant={isNext ? 'bodyStrong' : 'name'} tone={past ? 'muted' : 'default'} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={{ flexShrink: 1 }}>
            {t(`prayer.${field}`)}
          </AppText>
          {word}
        </View>
        {adhanTime}
        {iqamaTime}
      </View>
    </View>
  );
}
