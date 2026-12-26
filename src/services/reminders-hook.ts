import { useEffect, useSyncExternalStore } from 'react';

import { registerTopUp } from '@/alerts/top-up';
import { useStore } from '@/hooks/store-provider';

import type { RemindersState } from './reminders';
import { reminders } from './reminders-phone';

export const useReminders = (): RemindersState => useSyncExternalStore(reminders.subscribe, reminders.state);

/** Once, for as long as the app is open. */
export function useRemindersRunning(): void {
  const store = useStore();
  useEffect(() => {
    void registerTopUp();
    return reminders.start(store);
  }, [store]);
}
