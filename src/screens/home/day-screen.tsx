import { Stack } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { AppText } from '@/components/app-text';
import { DateBar } from '@/components/date-bar';
import { DatePickerSheet } from '@/components/date-picker-sheet';
import { DayTable } from '@/components/day-table';
import { useHijriText } from '@/components/hijri';
import { MasjidNotFound } from '@/components/masjid-not-found';
import { QueryView } from '@/components/query-view';
import { Screen } from '@/components/screen';
import { hasTimes } from '@/core/next';
import type { ServiceDate, Uuid } from '@/core/types';
import type { Masjid } from '@/data/contract';
import { useStoreQuery } from '@/hooks/store-provider';
import { useMasjidName } from '@/hooks/use-masjid-name';
import { useToday } from '@/hooks/use-today';
import { useLocale } from '@/i18n';
import { loadTimes, type MasjidTimes } from '@/services/resolved-days';
import { spacing } from '@/theme';

import { ChangeRows } from './change-sheet';
import { DayOrigin } from './day-heading';
import { DayNotes } from './day-notes';

/** Any date to read, with the same labels as Home. Opened from Dates. */
export function DayScreen({ masjidId, date }: { masjidId: Uuid; date?: ServiceDate }) {
  const query = useStoreQuery(`day:${masjidId}`, async (s) => {
    const masjid = await s.getMasjid(masjidId);
    return masjid && { masjid, times: await loadTimes(s, masjidId), several: (await s.listMasjids()).length > 1 };
  });
  if (query.status !== 'ready') return <Screen><QueryView query={query}>{() => null}</QueryView></Screen>;
  return query.data ? <Day {...query.data} requested={date} /> : <MasjidNotFound />;
}

function Day({ masjid, times, several, requested }: { masjid: Masjid; times: MasjidTimes; several: boolean; requested?: ServiceDate }) {
  const { t, list } = useLocale();
  const name = useMasjidName()(masjid);
  const hijriText = useHijriText();
  const today = useToday(masjid.timezone);
  const [date, setDate] = useState(requested ?? today);
  const [picking, setPicking] = useState(false);
  const day = times.on(date);
  const saved = times.isSaved(date);
  const below = list([several && name, hijriText(day.hijri)]);
  return (
    <Screen>
      <Stack.Screen options={{ title: t(saved ? 'day.saved' : hasTimes(day) ? 'estimate.title' : 'editor.title.add') }} />
      <View style={{ gap: spacing.md }}>
        <DateBar date={date} onDate={setDate} onOpen={() => setPicking(true)}>
          {!!below && <AppText variant="label" tone="muted" style={{ textAlign: 'center' }}>{below}</AppText>}
        </DateBar>
        <DayOrigin masjid={masjid} day={day} saved={saved} />
      </View>
      <View style={{ marginHorizontal: -spacing.edge }}><DayTable day={day} /></View>
      <DayNotes day={day} />
      <ChangeRows masjidId={masjid.id} day={day} saved={saved} />
      {picking && (
        <DatePickerSheet
          masjidId={masjid.id} value={date} today={today} onClose={() => setPicking(false)}
          onPick={(next) => {
            setDate(next);
            setPicking(false);
          }}
        />
      )}
    </Screen>
  );
}
