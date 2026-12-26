import { useIsFocused } from 'expo-router';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

/** True only while this screen is the one in front and the app itself is open, so nothing runs unseen. */
export function useScreenActive(): boolean {
  const focused = useIsFocused();
  const [open, setOpen] = useState(() => AppState.currentState !== 'background');
  useEffect(() => {
    const change = AppState.addEventListener('change', (state) => setOpen(state === 'active'));
    return () => change.remove();
  }, []);
  return focused && open;
}
