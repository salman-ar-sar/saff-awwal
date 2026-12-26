import { zone } from '@/core/zone';
import type { ServiceDate } from '@/core/types';

import { useNow } from './use-now';

/** Today at the masjid. Moves on at its midnight and when the app comes back to the front. */
export function useToday(timezone: string): ServiceDate {
  return zone.today(timezone, useNow());
}
