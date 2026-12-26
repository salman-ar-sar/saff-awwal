import type { ReactNode } from 'react';
import { View } from 'react-native';

import { useAnnounce } from '@/hooks/use-announce';
import { continuous, radius, spacing, useColors } from '@/theme';

import { AppText } from './app-text';

type NoticeTone = 'info' | 'warning' | 'danger' | 'estimate';

/** A message in the flow of a screen. Never relies on colour alone: the words carry the meaning. */
export function Notice({ tone = 'info', title, children }: { tone?: NoticeTone; title?: string; children?: ReactNode }) {
  const colors = useColors();
  const look = {
    info: { fill: colors.sunken, tone: 'default' },
    warning: { fill: colors.warningSoft, tone: 'warning' },
    danger: { fill: colors.dangerSoft, tone: 'danger' },
    estimate: { fill: colors.estimateSoft, tone: 'estimate' },
  } as const;
  const urgent = tone === 'danger' || tone === 'warning';
  useAnnounce(urgent && (title ?? (typeof children === 'string' ? children : null)));
  return (
    <View
      accessibilityLiveRegion="polite"
      style={[{ backgroundColor: look[tone].fill, borderRadius: radius.lg, paddingHorizontal: spacing.lg, paddingVertical: 14, gap: spacing.xs }, continuous]}
    >
      {title != null && <AppText variant="bodyStrong" tone={look[tone].tone}>{title}</AppText>}
      {typeof children === 'string' ? <AppText variant="label" tone={tone === 'estimate' ? 'estimate' : 'default'}>{children}</AppText> : children}
    </View>
  );
}
