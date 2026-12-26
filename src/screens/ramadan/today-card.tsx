import { View } from 'react-native';

import { AppText } from '@/components/app-text';
import { Card } from '@/components/card';
import { showFailure } from '@/components/dialogs';
import { SwitchRow } from '@/components/switch-row';
import { Figures, useTimeLabel, useTimeNote } from '@/components/time-cell';
import { toHijri } from '@/core/hijri';
import { isGuess } from '@/core/next';
import type { OverrideField, ResolvedDay, Timed } from '@/core/types';
import { zone } from '@/core/zone';
import type { Masjid, RamadanSettings } from '@/data/contract';
import { useStore, useStoreQuery } from '@/hooks/store-provider';
import { useLocale } from '@/i18n';
import { spacing } from '@/theme';

import { inRamadan, type Ramadan } from './use-ramadan';

/** Why Suhoor or Iftar is a dash. */
export function useMissingReason() {
  const { t } = useLocale();
  return (day: ResolvedDay, masjid: Masjid): string[] => {
    const why = (event: 'fajr' | 'maghrib') =>
      t(masjid.latitude === null ? `ramadan.missing.${event}.unsaved` : `ramadan.missing.${event}.sun`);
    return [...(day.adhan.fajr ? [] : [why('fajr')]), ...(day.adhan.maghrib ? [] : [why('maghrib')])];
  };
}

function TimeRow({ name, field, time, detail }: { name: string; field: OverrideField; time: Timed | null; detail?: string | null }) {
  const { t, list } = useLocale();
  const label = useTimeLabel();
  const note = useTimeNote()(field, time?.at);
  const estimated = isGuess(time);
  return (
    <View
      accessible accessibilityLabel={list([label({ label: name, value: time?.at, estimated }), detail])}
      style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.md }}
    >
      <View style={{ flexGrow: 1, flexShrink: 1, gap: 2 }}>
        <AppText variant="bodyStrong">{name}</AppText>
        {!!detail && <AppText variant="label" tone="muted">{detail}</AppText>}
      </View>
      <View style={{ alignItems: 'flex-end' }}>
        <Figures value={time?.at} variant="timeStrong" tone={estimated ? 'estimate' : 'default'} dashed={estimated} />
        {estimated && <AppText variant="mark" tone="estimate">{t('time.estimate')}</AppText>}
        {!!note && <AppText variant="caption" tone="muted">{note}</AppText>}
      </View>
    </View>
  );
}

/** One date's times, with the fast switch when that date has arrived. */
export function TodayCard({ masjid, ramadan, prefs }: { masjid: Masjid; ramadan: Ramadan; prefs: RamadanSettings }) {
  const { t, list, formatDate, formatDay } = useLocale();
  const store = useStore();
  const reasons = useMissingReason();
  const { day, evening, today, active, preview } = ramadan;
  const fasting = active && inRamadan(day) && day.date <= today;
  const fast = useStoreQuery(`fast:${day.date}`, (s) => s.getFasts(day.date, day.date));
  const done = fast.status === 'ready' && fast.data.some((f) => f.completed);
  const { suhoorEnds = null, iftar = null } = day.ramadan ?? {};
  const taraweeh = evening.ramadan?.taraweeh ?? null;
  // None on the eve of Eid, where "Not set" would be wrong.
  const prayed = toHijri(zone.addDays(evening.date, 1), masjid.hijriOffset)?.month === 9 || (preview && !inRamadan(evening));
  const rakats = prefs.rakats === null ? null : t('ramadan.rakats', { count: prefs.rakats });
  const early = evening.issues.some((i) => i.field === 'taraweeh' && i.code === 'out_of_order');
  const detail = list([evening.date !== day.date && t('ramadan.taraweeh.tonight', { date: formatDay(evening.date) }), rakats, prefs.notes]);
  const when = t(day.date > today ? 'home.tomorrow' : 'ramadan.today');

  return (
    <View style={{ gap: spacing.sm }}>
      <View>
        {active && inRamadan(day) && <AppText variant="heading">{t('ramadan.day', { day: day.hijri!.day })}</AppText>}
        <AppText variant="label" tone="muted" accessibilityLabel={list([when, formatDate(day.date)])}>{list([when, formatDay(day.date)])}</AppText>
      </View>
      <Card divided>
        <TimeRow name={t('ramadan.suhoor')} field="fajr" time={suhoorEnds} />
        <TimeRow name={t('ramadan.iftar')} field="maghrib" time={iftar} />
        {prayed && (taraweeh || prefs.taraweeh || rakats || prefs.notes) && <TimeRow name={t('ramadan.taraweeh')} field="taraweeh" time={taraweeh} detail={detail} />}
        {fasting && (
          <SwitchRow
            title={t('ramadan.fast')} value={done}
            onChange={(value) => void store.setFast(day.date, value).catch(() => showFailure(t, 'save'))}
          />
        )}
      </Card>
      {[...reasons(day, masjid), ...(early ? [t('ramadan.taraweeh.early')] : [])].map((reason) => (
        <AppText key={reason} variant="label" tone="muted">{reason}</AppText>
      ))}
    </View>
  );
}
