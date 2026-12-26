import { SectionList, View } from 'react-native';

import { AppText } from '@/components/app-text';
import { Badge } from '@/components/badge';
import { useDaySummary } from '@/components/day-summary';
import { ListRow } from '@/components/list-row';
import { QueryView } from '@/components/query-view';
import { Sheet } from '@/components/sheet';
import type { ServiceDate } from '@/core/types';
import type { Masjid, MasjidStore, StoredDay } from '@/data/contract';
import { useStoreQuery } from '@/hooks/store-provider';
import { useMasjidName } from '@/hooks/use-masjid-name';
import { useLocale } from '@/i18n';
import { spacing, useColors } from '@/theme';

interface Source { key: string; title: string; day: StoredDay; masjid: Masjid | null }

async function loadSources(store: MasjidStore, masjidId: string, date: ServiceDate) {
  const [history, masjids] = await Promise.all([store.history(masjidId, { excludeDate: date }), store.listMasjids()]);
  const others = await Promise.all(
    masjids.filter((m) => m.id !== masjidId).map(async (masjid) => {
      const [day] = await store.history(masjid.id, { limit: 1 });
      return day ? { masjid, day } : null;
    }),
  );
  return { history, others: others.filter((o) => o !== null) };
}

/** Picks a day to copy. It hands the day back to the editor and can save nothing itself. */
export function CopySheet({ masjid, date, onPick, onClose }: {
  masjid: Masjid;
  date: ServiceDate;
  onPick: (day: StoredDay, sourceName: string) => void;
  onClose: () => void;
}) {
  const { t, list, formatDate, formatDay } = useLocale();
  const colors = useColors();
  const summary = useDaySummary();
  const masjidName = useMasjidName();
  const query = useStoreQuery(`copy:${masjid.id}:${date}`, (s) => loadSources(s, masjid.id, date));
  return (
    <Sheet visible size="full" scroll={false} title={t('copy.title')} onClose={onClose}>
      <QueryView query={query}>
        {({ history, others }) => (
          <SectionList<Source, { title: string; empty: string; data: Source[] }>
            style={{ flex: 1, marginHorizontal: -spacing.edge }}
            contentContainerStyle={{ paddingBottom: spacing.xxxl }}
            stickySectionHeadersEnabled={false}
            ListHeaderComponent={<AppText tone="muted" style={{ paddingHorizontal: spacing.edge }}>{t('copy.body')}</AppText>}
            sections={[
              {
                title: t('copy.history', { name: masjidName(masjid) }),
                empty: t('copy.history.empty'),
                data: history.map((day) => ({ key: day.id, title: formatDate(day.date), day, masjid: null })),
              },
              {
                title: t('copy.masjids'),
                empty: t('copy.masjids.empty'),
                data: others.map((o) => ({ key: o.day.id, title: masjidName(o.masjid), day: o.day, masjid: o.masjid })),
              },
            ]}
            renderSectionHeader={({ section }) => (
              <View style={{ paddingHorizontal: spacing.edge, paddingTop: spacing.xl, paddingBottom: spacing.sm }}>
                <AppText variant="heading">{section.title}</AppText>
              </View>
            )}
            renderSectionFooter={({ section }) =>
              section.data.length === 0 ? <AppText tone="muted" style={{ paddingHorizontal: spacing.edge }}>{section.empty}</AppText> : null
            }
            ItemSeparatorComponent={() => <View style={{ height: spacing.joint }} />}
            renderItem={({ item }) => {
              const line = summary(item.day);
              const date = item.masjid && formatDay(item.day.date);
              return (
                <View style={{ backgroundColor: colors.surface }}>
                  <ListRow
                    title={item.masjid ? item.title : formatDay(item.day.date)}
                    detail={date ? `${date}\n${line.seen}` : line.seen}
                    badge={line.estimates && <Badge tone="estimate" label={line.estimates} />}
                    accessibilityLabel={list([item.title, item.masjid && formatDate(item.day.date), line.spoken])}
                    onPress={() => onPick(item.day, item.title)}
                  />
                </View>
              );
            }}
          />
        )}
      </QueryView>
    </Sheet>
  );
}
