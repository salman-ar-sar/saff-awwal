import { useAnnounce } from '@/hooks/use-announce';

import { AppText } from './app-text';

/** What needs fixing, read aloud as it appears. */
export function ErrorText({ children }: { children: string }) {
  useAnnounce(children);
  return <AppText variant="label" tone="danger" accessibilityLiveRegion="polite">{children}</AppText>;
}
