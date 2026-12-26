import { getCurrentPositionAsync, LocationAccuracy, requestForegroundPermissionsAsync } from 'expo-location';
import { useEffect, useRef, useState } from 'react';

export type LookupState = 'idle' | 'finding' | 'found' | 'denied' | 'failed';
const GIVE_UP_AFTER = 20_000;

/** One reading, when asked. Permission is requested only here, and nothing keeps watching afterwards. */
export function useLocationLookup(onFound: (place: { latitude: number; longitude: number }) => void) {
  const [state, setState] = useState<LookupState>('idle');
  const run = useRef(0);
  useEffect(() => () => void run.current++, []);

  async function find() {
    const mine = ++run.current;
    const finish = (next: LookupState) => mine === run.current && setState(next);
    setState('finding');
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const { granted } = await requestForegroundPermissionsAsync();
      if (!granted) return finish('denied');
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Location timed out')), GIVE_UP_AFTER);
      });
      const { coords } = await Promise.race([getCurrentPositionAsync({ accuracy: LocationAccuracy.Balanced }), timeout]);
      if (mine !== run.current) return;
      onFound({ latitude: coords.latitude, longitude: coords.longitude });
      finish('found');
    } catch {
      finish('failed');
    } finally {
      clearTimeout(timer);
    }
  }
  /** Forgets a reading still on its way: what it would fill in has been edited since it was asked for. */
  function cancel() {
    run.current++;
    setState('idle');
  }
  return { state, find, cancel };
}
