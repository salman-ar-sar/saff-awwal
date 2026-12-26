import { router } from 'expo-router';

import { Button } from '@/components/button';
import { EmptyState } from '@/components/empty-state';
import { QueryView } from '@/components/query-view';
import { Screen } from '@/components/screen';
import { useStoreQuery } from '@/hooks/store-provider';
import { useLocale } from '@/i18n';
import { DatesScreen } from '@/screens/dates-screen';

/** The dates of the masjid in use, which the store lists first. */
export default function DatesTab() {
  const { t } = useLocale();
  const query = useStoreQuery('masjids', (s) => s.listMasjids());
  if (query.status !== 'ready') return <Screen tab><QueryView query={query}>{() => null}</QueryView></Screen>;
  const active = query.data[0];
  if (active) return <DatesScreen tab masjidId={active.id} />;
  // Reached only by a link. Not a redirect: every tab is drawn from the start, and this one must not move the others.
  return (
    <Screen tab title={t('history.title')}>
      <EmptyState title={t('history.empty.title')} body={t('welcome.body')}>
        <Button title={t('masjids.add')} onPress={() => router.push('/masjid/new')} />
      </EmptyState>
    </Screen>
  );
}
