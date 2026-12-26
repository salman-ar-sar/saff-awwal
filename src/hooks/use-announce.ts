import { useEffect } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';

/**
 * Reads text aloud when it appears or changes. Android does this itself for anything marked accessibilityLiveRegion;
 * iOS has no such mark, so it is told. Queued, so several messages at once are all heard.
 */
export function useAnnounce(text: string | null | undefined | false) {
  useEffect(() => {
    if (text && Platform.OS === 'ios') AccessibilityInfo.announceForAccessibilityWithOptions(text, { queue: true });
  }, [text]);
}
