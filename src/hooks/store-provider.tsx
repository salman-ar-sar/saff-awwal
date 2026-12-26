import { createContext, use, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';

import type { MasjidStore } from '@/data/contract';

const StoreContext = createContext<MasjidStore | null>(null);

export function StoreProvider({ store, children }: { store: MasjidStore; children: ReactNode }) {
  return <StoreContext value={store}>{children}</StoreContext>;
}

export function useStore(): MasjidStore {
  const store = use(StoreContext);
  if (!store) throw new Error('useStore needs a StoreProvider');
  return store;
}

export type Query<T> =
  | { status: 'loading'; data?: undefined; retry: () => void }
  | { status: 'error'; data?: undefined; retry: () => void }
  | { status: 'ready'; data: T; retry: () => void };

/**
 * Reads from the store and reads again after every committed change. `key` names what is being read:
 * when it changes, the old result is dropped at once, so one masjid's times never show under another.
 */
export function useStoreQuery<T>(key: string, load: (store: MasjidStore) => Promise<T>): Query<T> {
  const store = useStore();
  const [result, setResult] = useState<{ key: string; data: T } | { key: string; failed: true } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const latestLoad = useRef(load);
  useEffect(() => {
    latestLoad.current = load;
  });

  useEffect(() => {
    let run = 0;
    let mounted = true;
    const read = () => {
      const mine = ++run;
      const current = () => mounted && mine === run;
      latestLoad.current(store).then(
        (data) => current() && setResult({ key, data }),
        () => current() && setResult({ key, failed: true }),
      );
    };
    read();
    const unsubscribe = store.subscribe(read);
    return () => {
      mounted = false;
      unsubscribe();
    };
  }, [store, key, attempt]);

  const retry = useCallback(() => {
    setResult(null);
    setAttempt((n) => n + 1);
  }, []);
  if (result?.key !== key) return { status: 'loading', retry };
  return 'failed' in result ? { status: 'error', retry } : { status: 'ready', data: result.data, retry };
}
