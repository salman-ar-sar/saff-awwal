import { useWindowDimensions, View } from 'react-native';

import { AppText } from '@/components/app-text';
import { Card } from '@/components/card';
import { showFailure } from '@/components/dialogs';
import { Icon } from '@/components/icon';
import { Figures, useFiguresWidth, useTimeLabel, useTimeNote } from '@/components/time-cell';
import { Touch } from '@/components/touch';
import { isGuess } from '@/core/next';
import type { OverrideField, ResolvedDay, ServiceDate, Timed } from '@/core/types';
import { dateParts, zone } from '@/core/zone';
import type { Masjid } from '@/data/contract';
import { useStore, useStoreQuery } from '@/hooks/store-provider';
import { useResolvedDays } from '@/hooks/use-resolved-days';
import { useLocale } from '@/i18n';
import { radius, spacing, stackAtFontScale, touch, useColors } from '@/theme';

import { useMissingReason } from './today-card';

type Column = { key: 'suhoorEnds' | 'iftar' | 'taraweeh'; field: OverrideField; name: 'ramadan.suhoor' | 'ramadan.iftar' | 'ramadan.taraweeh' };
const COLUMNS: readonly Column[] = [
  { key: 'suhoorEnds', field: 'fajr', name: 'ramadan.suhoor' },
  { key: 'iftar', field: 'maghrib', name: 'ramadan.iftar' },
  { key: 'taraweeh', field: 'taraweeh', name: 'ramadan.taraweeh' },
];

interface Props { masjid: Masjid; year: number; dates: ServiceDate[]; today: ServiceDate }

export function Month({ masjid, year: hijriYear, dates, today }: Props) {
  const { t, list, language, formatDate } = useLocale();
  const first = dates[0]!;
  const last = dates[dates.length - 1]!;
  // From the day before: the first Taraweeh is on the evening before the first fast.
  const days = useResolvedDays(masjid.id, zone.addDays(first, -1), dates.length + 1);
  const fasts = useStoreQuery(`fasts:${first}:${last}`, (s) => s.getFasts(first, last));
  const reasons = useMissingReason();
  const { fontScale } = useWindowDimensions();
  const figures = useFiguresWidth('time');
  if (days.status !== 'ready' || fasts.status !== 'ready') return null;

  const [eve, ...fastDays] = days.data as [ResolvedDay, ...ResolvedDay[]];
  const firstNight = eve.ramadan?.taraweeh ?? null;
  const done = new Set(fasts.data.filter((f) => f.completed).map((f) => f.date));
  const columns = COLUMNS.filter((c) => c.key !== 'taraweeh' || days.data.some((d) => d.ramadan?.taraweeh));
  const stacked = fontScale >= stackAtFontScale;
  // Every row leaves the same room for the checkbox once one has it, so that the times stay in their columns.
  const marking = first <= today;
  const year = first.slice(0, 4) === last.slice(0, 4) ? dateParts(first, language).year : null;
  // Today counts once it is marked: before that the day is not over.
  const counted = dates.filter((d) => d < today || (d === today && done.has(d))).length;
  const why = [...new Set(fastDays.flatMap((d) => reasons(d, masjid)))];

  return (
    <View style={{ gap: spacing.sm }}>
      <View>
        <AppText variant="heading">{list([t('ramadan.month', { year: hijriYear }), year])}</AppText>
        {today < first && <AppText variant="label" tone="muted">{t('ramadan.begins', { date: formatDate(first) })}</AppText>}
        <AppText variant="label" tone="muted">{t('ramadan.sighting')}</AppText>
        {counted > 0 && <AppText variant="bodyStrong">{t('ramadan.count', { done: dates.filter((d) => d <= today && done.has(d)).length, count: counted })}</AppText>}
        {columns.some((c) => c.key === 'taraweeh') && <AppText variant="label" tone="muted">{t('ramadan.taraweeh.evening')}</AppText>}
      </View>
      {firstNight && <FirstNight date={eve.date} time={firstNight} />}
      {!stacked && (
        // Each row reads its own headings, so these are for the eye.
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ flexDirection: 'row', paddingStart: spacing.md, paddingEnd: marking ? touch : spacing.md, gap: spacing.xs }}>
          <View style={{ flex: 1 }} />
          {columns.map((c) => (
            <View key={c.key} style={{ minWidth: figures, direction: 'ltr', alignItems: 'flex-end' }}>
              <AppText variant="caption" tone="muted">{t(c.name)}</AppText>
            </View>
          ))}
        </View>
      )}
      <Card divided style={{ borderRadius: radius.lg }}>
        {fastDays.map((day, i) => (
          <DayRow
            key={day.date} number={i + 1} day={day} today={today} done={done.has(day.date)} stacked={stacked} columns={columns}
            last={day.date === last} marking={marking} dated={year !== null}
          />
        ))}
      </Card>
      {why.map((reason) => <AppText key={reason} variant="label" tone="muted">{reason}</AppText>)}
    </View>
  );
}

function FirstNight({ date, time }: { date: ServiceDate; time: Timed }) {
  const { t, list, formatDay, formatTime } = useLocale();
  const label = useTimeLabel();
  const estimated = isGuess(time);
  const title = t('ramadan.taraweeh.first', { date: formatDay(date) });
  return (
    <Card>
      <View accessible accessibilityLabel={label({ label: title, value: time.at, estimated })}>
        <AppText variant="label">{title}</AppText>
        <AppText variant="timeStrong" tone={estimated ? 'estimate' : 'default'}>{list([formatTime(time.at), estimated && t('time.estimate')])}</AppText>
      </View>
    </Card>
  );
}

function DayRow({ number, day, today, done, columns, stacked, last, marking, dated }: {
  number: number; day: ResolvedDay; today: ServiceDate; done: boolean; columns: Column[]; stacked: boolean;
  /** Its evening is the eve of Eid: no Taraweeh, which is not the same as one not set. */
  last: boolean;
  /** Some row has a checkbox. */
  marking: boolean;
  /** The heading gives the year. */
  dated: boolean;
}) {
  const { t, list, language, formatDate, formatDay } = useLocale();
  const { weekday, day: date, month } = dateParts(day.date, language);
  const colors = useColors();
  const store = useStore();
  const label = useTimeLabel();
  const note = useTimeNote();
  const figures = useFiguresWidth('time');
  const isToday = day.date === today;
  const times = columns.map((c) => ({ ...c, time: (day.ramadan?.[c.key] ?? null) as Timed | null, none: last && c.key === 'taraweeh' }));
  const spoken = list([
    t('ramadan.day', { day: number }), formatDate(day.date), isToday && t('ramadan.today'),
    ...times.filter((x) => !x.none).map(({ name, time }) => label({ label: t(name), value: time?.at, estimated: isGuess(time) })),
  ]);
  return (
    <View
      testID={isToday ? 'ramadan-today' : undefined}
      style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: isToday ? colors.band : undefined, minHeight: touch }}
    >
      <View
        accessible accessibilityLabel={spoken}
        style={{ flex: 1, flexDirection: stacked ? 'column' : 'row', alignItems: stacked ? 'stretch' : 'center', gap: spacing.xs, paddingStart: spacing.md, paddingEnd: marking ? 0 : spacing.md, paddingVertical: spacing.sm }}
      >
        <View style={{ flex: stacked ? undefined : 1 }}>
          <AppText variant="bodyStrong">{number}</AppText>
          <AppText variant="caption" tone="muted">{dated ? `${weekday} ${date} ${month}` : formatDay(day.date)}</AppText>
          {isToday && <AppText variant="caption" tone="accent">{t('ramadan.today')}</AppText>}
        </View>
        {times.map(({ key, field, name, time, none }) => {
          if (none) return stacked ? null : <View key={key} style={{ width: figures }} />;
          const estimated = isGuess(time);
          const extra = note(field, time?.at);
          return (
            <View key={key} style={stacked ? { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: spacing.sm } : { alignItems: 'flex-end' }}>
              {stacked && <AppText variant="label">{t(name)}</AppText>}
              <View style={{ alignItems: 'flex-end' }}>
                <Figures value={time?.at} variant="time" tone={estimated ? 'estimate' : 'default'} dashed={estimated} />
                {estimated && <AppText variant="mark" tone="estimate">{t('time.estimate')}</AppText>}
                {!!extra && <AppText variant="caption" tone="muted">{extra}</AppText>}
              </View>
            </View>
          );
        })}
      </View>
      {day.date <= today ? (
        <Touch
          accessibilityRole="checkbox" accessibilityState={{ checked: done }}
          accessibilityLabel={list([t('ramadan.fast'), formatDate(day.date)])}
          onPress={() => void store.setFast(day.date, !done).catch(() => showFailure(t, 'save'))}
          frame={{ width: touch, minHeight: touch }}
          style={{ alignItems: 'center', justifyContent: 'center', minHeight: touch }}
        >
          <View style={{ width: 24, height: 24, borderRadius: 12, borderWidth: done ? 0 : 1.5, borderColor: colors.control, backgroundColor: done ? colors.accent : undefined, alignItems: 'center', justifyContent: 'center' }}>
            {done && <Icon name="check" size={16} color={colors.onAccent} />}
          </View>
        </Touch>
      ) : marking && <View style={{ width: touch }} />}
    </View>
  );
}
