import { QueryView } from '@/components/query-view';
import { Screen } from '@/components/screen';
import type { Masjid } from '@/data/contract';
import { useStoreQuery } from '@/hooks/store-provider';

import { HomeScreen } from './home/home-screen';
import { WelcomeScreen } from './welcome-screen';

/** "/" is Welcome until there is a masjid, and Welcome again when the last one is deleted. */
export function IndexScreen() {
  const query = useStoreQuery('masjids', (s) => s.listMasjids());
  if (query.status !== 'ready') return <Screen tab><QueryView query={query}>{() => null}</QueryView></Screen>;
  const [first, ...rest] = query.data;
  return first ? <HomeScreen masjids={[first, ...rest] satisfies [Masjid, ...Masjid[]]} /> : <WelcomeScreen />;
}
