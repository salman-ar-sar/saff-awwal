import type { ResolvedDay, ServiceDate, Uuid } from '@/core/types';
import { loadTimes, resolveDays, type MasjidTimes } from '@/services/resolved-days';

import { useStoreQuery, type Query } from './store-provider';

/** `count` dates in a row, worked out again after every saved change. */
export function useResolvedDays(masjidId: Uuid, fromDate: ServiceDate, count: number): Query<ResolvedDay[]> {
  return useStoreQuery(`resolved:${masjidId}:${fromDate}:${count}`, (s) => resolveDays(s, masjidId, fromDate, count));
}

/** The masjid's times themselves, for a screen that tries out changes. Null when the masjid is gone. */
export function useMasjidTimes(masjidId: Uuid): Query<MasjidTimes | null> {
  return useStoreQuery(`times:${masjidId}`, async (s) => ((await s.getMasjid(masjidId)) ? loadTimes(s, masjidId) : null));
}
