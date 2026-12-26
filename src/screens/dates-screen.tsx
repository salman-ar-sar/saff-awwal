import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { AppText } from '@/components/app-text';
import { Badge } from '@/components/badge';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { useDaySummary } from '@/components/day-summary';
import { HijriSheet } from '@/components/hijri';
import { ListRow } from '@/components/list-row';
import { MasjidNotFound } from '@/components/masjid-not-found';
import { MonthCalendar, useCalendarMargin } from '@/components/month-calendar';
import { QueryView } from '@/components/query-view';
import { Screen } from '@/components/screen';
import { Sheet } from '@/components/sheet';
import type { ServiceDate, Uuid } from '@/core/types';
import { dateParts, zone } from '@/core/zone';
import type { Masjid, StoredDay } from '@/data/contract';
import { useStoreQuery } from '@/hooks/store-provider';
import { useMasjidName } from '@/hooks/use-masjid-name';
import { useToday } from '@/hooks/use-today';
import { useLocale } from '@/i18n';
import { FollowSaved } from '@/screens/follow/follow-saved';
import { FillSavedIqamas } from '@/screens/iqama/fill-saved';
import { UnfinishedTimetable } from '@/screens/monthly/unfinished';
import { spacing } from '@/theme';

/** The dates of a masjid: the Dates tab for the one in use, or a screen of its own for any other. */
export function DatesScreen({ masjidId, tab = false }: { masjidId: Uuid; tab?: boolean }) {
  const query = useStoreQuery(`history:${masjidId}`, async (s) => ({
    masjid: await s.getMasjid(masjidId), days: await s.history(masjidId), several: (await s.listMasjids()).length > 1,
  }));
  if (query.status !== 'ready') return <Screen tab={tab}><QueryView query={query}>{() => null}</QueryView></Screen>;
  const { masjid, days, several } = query.data;
  if (!masjid) return <MasjidNotFound />;
  return <Dates masjid={masjid} days={days} tab={tab} named={several || !tab} />;
}

function Dates({ masjid, days, tab, named }: { masjid: Masjid; days: StoredDay[]; tab: boolean; named: boolean }) {
  const { t } = useLocale();
  const masjidName = useMasjidName();
  const calendarMargin = useCalendarMargin();
  const today = useToday(masjid.timezone);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [sheet, setSheet] = useState<'hijri' | 'add' | null>(null);
  const estimates = masjid.latitude !== null;
  /** Times are there to be read before they are changed. A date with none has only the editor to offer. */
  const pick = (date: ServiceDate) => {
    const params = { id: masjid.id, date };
    if (estimates || days.some((d) => d.date === date)) router.push({ pathname: '/masjid/[id]/day', params });
    else router.push({ pathname: '/masjid/[id]/timetable', params });
  };
  return (
    <Screen tab={tab} title={t('history.title')}>
      <View style={{ gap: spacing.lg }}>
        {named && <AppText tone="muted">{masjidName(masjid)}</AppText>}
        <UnfinishedTimetable masjidId={masjid.id} onContinue={() => router.push({ pathname: '/masjid/[id]/monthly', params: { id: masjid.id, resume: '1' } })} />
        <FillSavedIqamas masjid={masjid} history={days} today={today} />
        <FollowSaved masjidId={masjid.id} today={today} />
        <View style={{ marginHorizontal: calendarMargin - spacing.edge }}>
          <MonthCalendar
            masjidId={masjid.id} start={today} today={today} estimates={estimates} hijriOffset={masjid.hijriOffset}
            onHijri={() => setSheet('hijri')} onMonth={(first) => setMonth(first.slice(0, 7))} onPick={pick}
          />
        </View>
        <Button icon="add" title={t('editor.title.add')} onPress={() => setSheet('add')} />
        {days.length === 0 ? (
          <View style={{ gap: spacing.xs }}>
            <AppText variant="heading">{t('history.empty.title')}</AppText>
            <AppText tone="muted">{t('history.empty.body', { name: masjidName(masjid) })}</AppText>
          </View>
        ) : <SavedDates month={month} days={days} onPick={pick} />}
      </View>
      {sheet === 'hijri' && <HijriSheet masjid={masjid} onClose={() => setSheet(null)} />}
      {sheet === 'add' && <AddSheet masjidId={masjid.id} days={days} today={today} onClose={() => setSheet(null)} />}
    </Screen>
  );
}

/** The month in the calendar as a list, for reading its times one under the other. */
function SavedDates({ month, days, onPick }: { month: string; days: StoredDay[]; onPick: (date: ServiceDate) => void }) {
  const { t, list, language, formatDate, formatDay } = useLocale();
  const summary = useDaySummary();
  const [open, setOpen] = useState(false);
  const shown = days.filter((d) => d.date.startsWith(month)).sort((a, b) => a.date.localeCompare(b.date));
  if (shown.length === 0) return null;
  return (
    <Card divided>
      <ListRow
        title={t('dates.saved', { count: shown.length, month: dateParts(`${month}-01`, language).month })}
        chevron={open ? 'up' : 'down'} onPress={() => setOpen(!open)}
      />
      {open && shown.map((day) => {
        const line = summary(day);
        return (
          <ListRow
            key={day.id} title={formatDay(day.date)} detail={line.seen} accessibilityLabel={list([formatDate(day.date), line.spoken])}
            badge={line.estimates && <Badge tone="estimate" label={line.estimates} />} onPress={() => onPick(day.date)}
          />
        );
      })}
    </Card>
  );
}

function AddSheet({ masjidId, days, today, onClose }: { masjidId: Uuid; days: StoredDay[]; today: ServiceDate; onClose: () => void }) {
  const { t, formatDay } = useLocale();
  const saved = new Set(days.map((d) => d.date));
  let free = today;
  while (saved.has(free)) free = zone.addDays(free, 1);
  const go = (open: () => void) => () => {
    onClose();
    open();
  };
  return (
    <Sheet visible title={t('editor.title.add')} onClose={onClose}>
      <Card divided>
        <ListRow
          icon="camera" title={t('scan.title')} detail={t('dates.add.scan')}
          onPress={go(() => router.push({ pathname: '/masjid/[id]/scan', params: { id: masjidId } }))}
        />
        <ListRow
          icon="edit" title={t('dates.add.type')} detail={t('dates.add.type.detail', { date: formatDay(free) })}
          onPress={go(() => router.push({ pathname: '/masjid/[id]/timetable', params: { id: masjidId, date: free } }))}
        />
        <ListRow
          icon="dates" title={t('monthly.title')} detail={t('dates.add.month')}
          onPress={go(() => router.push({ pathname: '/masjid/[id]/monthly', params: { id: masjidId } }))}
        />
      </Card>
    </Sheet>
  );
}
