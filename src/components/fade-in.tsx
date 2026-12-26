import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated } from 'react-native';

import { useReduceMotion } from '@/hooks/use-reduce-motion';

/** Fades its content in when `of` changes, never on the first look and never with Reduce Motion. */
export function FadeIn({ of, children }: { of: string; children: ReactNode }) {
  const reduced = useReduceMotion();
  const [opacity] = useState(() => new Animated.Value(1));
  const shown = useRef(of);
  useEffect(() => {
    if (shown.current === of) return;
    shown.current = of;
    if (reduced !== false) return;
    opacity.setValue(0);
    Animated.timing(opacity, { toValue: 1, duration: 250, useNativeDriver: true }).start();
  }, [of, reduced, opacity]);
  return <Animated.View style={{ opacity }}>{children}</Animated.View>;
}
