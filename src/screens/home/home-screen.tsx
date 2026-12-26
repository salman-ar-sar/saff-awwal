import { Carpet } from '@/components/carpet';
import { QueryView } from '@/components/query-view';
import { Screen } from '@/components/screen';
import { hasTimes } from '@/core/next';
import type { Masjid } from '@/data/contract';

import { DayLineHome } from './day-line';
import { FrontRowHome } from './front-row';
import { useHome } from './use-home';

export function HomeScreen({ masjids }: { masjids: [Masjid, ...Masjid[]] }) {
  const home = useHome(masjids[0]); // the store lists the active masjid first
  // The same colour as what follows, so switching masjid does not flash white.
  if (home.status === 'loading') return <Carpet style={{ flex: 1 }} />;
  if (home.status === 'error') return <Screen tab><QueryView query={home}>{() => null}</QueryView></Screen>;
  const { view, day } = home.data;
  // A day with no times has nothing to put on a line, so both views ask for its times in the same way.
  if (view === 'day_line' && hasTimes(day)) return <DayLineHome home={home.data} masjids={masjids} />;
  return <FrontRowHome home={home.data} masjids={masjids} />;
}
