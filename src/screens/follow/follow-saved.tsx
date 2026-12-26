import { useMemo } from 'react';

import type { ServiceDate, Uuid } from '@/core/types';
import { useStoreQuery } from '@/hooks/store-provider';
import { followOffer } from '@/services/follow';

import { FollowOffer } from './follow-offer';

/** The same question as for a timetable, from the boards saved so far. */
export function FollowSaved({ masjidId, today }: { masjidId: Uuid; today: ServiceDate }) {
  const query = useStoreQuery(`follow:${masjidId}`, (s) => s.facts(masjidId));
  const facts = query.status === 'ready' ? query.data : null;
  const offer = useMemo(() => (facts && !facts.follows ? followOffer(facts) : null), [facts]);
  return facts && offer ? <FollowOffer facts={facts} offer={offer} today={today} /> : null;
}
