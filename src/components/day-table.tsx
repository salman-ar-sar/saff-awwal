import type { ReactNode } from 'react';
import { View } from 'react-native';

import { hasTimes, isGuess } from '@/core/next';
import type { OverrideField, Prayer, ResolvedDay, Timed, WallMinutes } from '@/core/types';
import { useLocale } from '@/i18n';
import { continuous, radius, spacing, useColors } from '@/theme';

import { AppText } from './app-text';
import { Figures, useFiguresWidth, useTimeLabel, useTimeNote } from './time-cell';
import { useStackedTimes } from './times-table';

const PRAYERS: readonly Prayer[] = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
const hidden = { accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' } as const;
/** How far an estimate's box reaches past its digits. */
const REACH = 8;
/** Between the two columns of times. */
const GAP = 52;

interface DayTableProps {
  day: ResolvedDay;
  /** The time everything else on the screen is about. */
  next?: OverrideField | null;
  isPast?: (time: Timed) => boolean;
}

/** Whole minutes from one time to another, or null when either is missing or they are the wrong way round. */
export function minutesBetween(from: Timed | null | undefined, to: Timed | null | undefined): number | null {
  if (!from || !to || to.instant < from.instant) return null;
  return Math.round((to.instant - from.instant) / 60_000);
}

/**
 * A day to read, not to edit. When every Adhan is the app's own estimate the word goes under each name and the
 * times are underlined; otherwise each estimate is a dashed box. Either way it has the word, the colour and the line.
 */
export function DayTable({ day, next = null, isPast = () => false }: DayTableProps) {
  const { t } = useLocale();
  const colors = useColors();
  const stacked = useStackedTimes();
  const width = useFiguresWidth('time');
  const known = hasTimes(day);
  const wholeDay = known && PRAYERS.every((p) => day.adhan[p] === null || isGuess(day.adhan[p]));

  const row = (p: Prayer) => {
    const isNext = next === p || next === `${p}Iqama`;
    const adhan = day.adhan[p];
    const iqama = day.iqama[p];
    const last = iqama ?? adhan;
    const past = !isNext && (last === null || isPast(last));
    const name = (
      <View style={{ flex: stacked ? undefined : 1 }}>
        <AppText variant={stacked ? 'heading' : isNext ? 'bodyStrong' : 'name'} tone={past && !stacked ? 'muted' : 'default'} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
          {t(`prayer.${p}`)}
        </AppText>
        {wholeDay && (isGuess(adhan) || isGuess(iqama)) && <AppText variant="mark" tone="estimate" {...hidden}>{t('time.estimate')}</AppText>}
      </View>
    );
    const adhanTime = <TimeText field={p} label={t(`field.${p}`)} value={adhan?.at} estimated={isGuess(adhan)} boxed={!wholeDay} past={past} />;
    const iqamaTime = (
      <TimeText
        field={`${p}Iqama`} strong label={t(`field.${p}Iqama`)} value={iqama?.at} estimated={isGuess(iqama)} boxed={!wholeDay} past={past}
        gap={minutesBetween(adhan, iqama)}
      />
    );
    return (
      <View
        key={p}
        style={{
          backgroundColor: isNext ? colors.band : undefined, paddingHorizontal: spacing.edge, minHeight: 47, justifyContent: 'center',
          paddingVertical: stacked ? spacing.lg : isNext ? 13 : 10, borderTopWidth: stacked ? 1 : 0, borderColor: colors.line,
        }}
      >
        {isNext && <View style={{ position: 'absolute', start: 0, top: 0, bottom: 0, width: 6, backgroundColor: colors.mark }} />}
        {stacked ? (
          <View style={{ gap: spacing.sm }}>
            {name}
            <StackedLine heading={t('column.adhan')}>{adhanTime}</StackedLine>
            <StackedLine heading={t('column.iqama')}>{iqamaTime}</StackedLine>
          </View>
        ) : (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: GAP }}>{name}{adhanTime}{iqamaTime}</View>
        )}
      </View>
    );
  };

  return (
    // Ten empty times say nothing the words above have not, so an unknown day is only drawn.
    <View {...(known ? null : hidden)}>
      {!stacked && (
        <View {...hidden} style={{ flexDirection: 'row', gap: GAP, paddingHorizontal: spacing.edge, paddingBottom: 2 }}>
          <View style={{ flex: 1 }} />
          {[t('column.adhan'), t('column.iqama')].map((heading) => (
            <Column key={heading} width={width}><AppText variant="caption" tone="muted" numberOfLines={1}>{heading}</AppText></Column>
          ))}
        </View>
      )}
      {PRAYERS.map(row)}
      {known && <OtherTimes day={day} next={next} />}
    </View>
  );
}

/** Sunrise and the Friday times, which have no Iqama. */
function OtherTimes({ day, next }: Pick<DayTableProps, 'day' | 'next'>) {
  const { t } = useLocale();
  const colors = useColors();
  const shown = [
    { field: 'sunrise', name: t('prayer.sunrise'), time: day.adhan.sunrise },
    { field: 'khutbah', name: t('field.khutbah.short'), time: day.jumuah?.khutbah },
    { field: 'jumuahSalah', name: t('field.jumuahSalah.short'), time: day.jumuah?.salah },
  ] as const;
  return (
    <View
      style={[
        { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.joint, marginHorizontal: spacing.edge, marginTop: spacing.md, borderRadius: radius.md, overflow: 'hidden' },
        continuous,
      ]}
    >
      {shown.map(({ field, name, time }) => {
        if (!time) return null;
        const estimated = isGuess(time);
        return (
          <View
            key={field}
            style={{
              flexGrow: 1, flexBasis: '40%', flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: spacing.sm,
              backgroundColor: next === field ? colors.band : colors.surface, paddingHorizontal: 14, paddingVertical: 9, minHeight: 41,
            }}
          >
            <View {...hidden}>
              <AppText variant="label" tone={next === field ? 'default' : 'muted'}>{name}</AppText>
              {estimated && <AppText variant="mark" tone="estimate">{t('time.estimate')}</AppText>}
            </View>
            <SmallTime
              field={field} label={t(`field.${field}`)} value={time.at} estimated={estimated} strong={next === field}
              gap={field === 'jumuahSalah' ? minutesBetween(day.jumuah?.khutbah, time) : null}
            />
          </View>
        );
      })}
    </View>
  );
}

export function SmallTime({ field, label, value, estimated, strong, small = false, gap }: {
  field: OverrideField; label: string; value: WallMinutes; estimated: boolean; strong: boolean; small?: boolean; gap: number | null;
}) {
  const { boardTime, t, list } = useLocale();
  const colors = useColors();
  const spoken = useTimeLabel()({ label, value, estimated, gap: gap === null ? null : { minutes: gap, from: 'khutbah' } });
  return (
    <View accessible accessibilityLabel={spoken}>
      <AppText variant={small ? 'section' : 'bodyStrong'} accessibilityRole="none" tone={estimated ? 'estimate' : strong ? 'default' : 'muted'} style={{ fontVariant: ['tabular-nums'] }}>
        {list([boardTime(field, value), value >= 1440 && t('time.nextDay')])}
      </AppText>
      {estimated && <View style={{ borderBottomWidth: 2, borderStyle: 'dashed', borderColor: colors.estimate }} />}
    </View>
  );
}

export function StackedLine({ heading, children }: { heading: string; children: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      <AppText tone="muted" {...hidden}>{heading}</AppText>
      {children}
    </View>
  );
}

/** As wide as "12:49" whatever is in it. Anything wider reaches out to the physical left and moves nothing. */
export function Column({ width, children }: { width: number; children: ReactNode }) {
  return (
    <View style={{ width, direction: 'ltr' }}>
      <View style={{ width: width + 48, alignSelf: 'flex-end', alignItems: 'flex-end' }}>{children}</View>
    </View>
  );
}

export function TimeText({ field, label, value, estimated = false, boxed = true, strong = false, past, gap = null }: {
  field: OverrideField;
  label: string;
  value: WallMinutes | undefined;
  estimated?: boolean;
  boxed?: boolean;
  strong?: boolean;
  past: boolean;
  gap?: number | null;
}) {
  const { t } = useLocale();
  const colors = useColors();
  const width = useFiguresWidth('time');
  const spoken = useTimeLabel()({ label, value, estimated, gap: gap === null ? null : { minutes: gap, from: 'adhan' } });
  const note = useTimeNote()(field, value);
  const box = estimated && boxed;
  return (
    <View accessible accessibilityLabel={spoken}>
      <Column width={width}>
        <View
          style={[
            { alignItems: 'flex-end' },
            box && {
              marginEnd: -REACH, paddingHorizontal: REACH - 1.5, paddingVertical: 2, borderRadius: radius.sm, borderWidth: 1.5, borderStyle: 'dashed',
              borderColor: colors.estimate, backgroundColor: colors.estimateSoft,
            },
          ]}
        >
          <Figures value={value} variant={strong ? 'timeStrong' : 'time'} tone={estimated ? 'estimate' : past ? 'muted' : 'default'} dashed={estimated && !boxed} />
          {box && <AppText variant="mark" tone="estimate">{t('time.estimate')}</AppText>}
          {!!note && <AppText variant="mark" tone={estimated ? 'estimate' : 'muted'} numberOfLines={1}>{note}</AppText>}
        </View>
      </Column>
    </View>
  );
}
