import { getForegroundPermissionsAsync, watchHeadingAsync, type LocationSubscription } from 'expo-location';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';

const NO_READING_AFTER = 2500; // ms
const LOW_FOR = 1500;
/** Of 0 to 3. On iOS 2 can still be 35 degrees out; on Android it is the usual level of a working compass. */
const GOOD = Platform.OS === 'ios' ? 3 : 2;

/**
 * Which way the phone points, in degrees from magnetic north.
 *
 * expo-location's compass also says how accurate it is, but on both platforms it works only with location permission,
 * magnetic heading included. Permission is never asked for here: it is used if the user gave it for another reason, and
 * otherwise the motion sensors take over. Both are silent rather than failing when a phone has no compass, so silence
 * is what is measured.
 */
export function useCompass(active: boolean, onHeading: (magnetic: number) => void) {
  const [source, setSource] = useState<'location' | 'motion' | 'none' | null>(null);
  const [live, setLive] = useState(false);
  const [low, setLow] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const latest = useRef(onHeading);
  useEffect(() => {
    latest.current = onHeading;
  });
  const read = useCallback((magnetic: number) => {
    if (!Number.isFinite(magnetic) || magnetic < 0) return;
    setLive(true);
    latest.current(magnetic);
  }, []);

  useEffect(() => {
    if (!active) return;
    let over = false;
    getForegroundPermissionsAsync().then(
      ({ granted }) => over || setSource(granted ? 'location' : 'motion'),
      () => over || setSource('motion'),
    );
    return () => {
      over = true;
      setSource(null);
      setLive(false);
    };
  }, [active, attempt]);

  useEffect(() => {
    if (source !== 'location') return;
    let over = false;
    let watching: LocationSubscription | undefined;
    let doubt: ReturnType<typeof setTimeout> | undefined;
    const giveUp = () => over || setSource('motion');
    watchHeadingAsync(({ magHeading, accuracy }) => {
      if (over) return;
      // Android says 0 until it has measured the accuracy, so only a doubt that lasts counts.
      if (accuracy < GOOD) doubt ??= setTimeout(() => setLow(true), LOW_FOR);
      else {
        clearTimeout(doubt);
        doubt = undefined;
        setLow(false);
      }
      read(magHeading);
    }, giveUp).then((subscription) => {
      if (over) subscription.remove();
      else watching = subscription;
    }, giveUp);
    return () => {
      over = true;
      clearTimeout(doubt);
      watching?.remove();
      setLow(false);
    };
  }, [source, read]);

  useEffect(() => {
    if (live || source === null || source === 'none') return;
    const timer = setTimeout(() => setSource(source === 'location' ? 'motion' : 'none'), NO_READING_AFTER);
    return () => clearTimeout(timer);
  }, [source, live]);

  return {
    state: source === 'none' ? 'none' : live ? 'live' : 'finding',
    low,
    /** Draw MotionCompass while this is true: a sensor hook cannot be switched off any other way. */
    motion: source === 'motion',
    read,
    retry: () => setAttempt((n) => n + 1),
  } as const;
}
