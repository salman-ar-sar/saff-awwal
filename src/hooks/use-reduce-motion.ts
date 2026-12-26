import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

/** null until the phone has answered, so nothing starts moving for someone who asked it not to. */
export function useReduceMotion(): boolean | null {
  const [reduced, setReduced] = useState<boolean | null>(null);
  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled().then(
      (on) => mounted && setReduced(on),
      () => mounted && setReduced(true),
    );
    const change = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => {
      mounted = false;
      change.remove();
    };
  }, []);
  return reduced;
}
