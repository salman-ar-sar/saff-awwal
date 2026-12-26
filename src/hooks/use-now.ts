import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

const MINUTE = 60_000;

/** The time, moving on as each minute begins and when the app comes back to the front. */
export function useNow(): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      clearTimeout(timer);
      const at = Date.now();
      setNow(at);
      timer = setTimeout(tick, MINUTE - (at % MINUTE) + 20); // just past the minute, never just before
    };
    timer = setTimeout(tick, MINUTE - (Date.now() % MINUTE) + 20);
    const appState = AppState.addEventListener('change', (state) => state === 'active' && tick());
    return () => {
      clearTimeout(timer);
      appState.remove();
    };
  }, []);
  return now;
}
