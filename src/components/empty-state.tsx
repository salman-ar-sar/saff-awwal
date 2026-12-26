import type { ReactNode } from 'react';
import { View } from 'react-native';

import { spacing } from '@/theme';

import { AppText } from './app-text';

export function EmptyState({ title, body, children }: { title: string; body?: string; children?: ReactNode }) {
  return (
    <View style={{ paddingVertical: spacing.xl, gap: spacing.edge }}>
      <View style={{ gap: spacing.sm }}>
        <AppText variant="lead" accessibilityRole="header">{title}</AppText>
        {body != null && <AppText tone="muted">{body}</AppText>}
      </View>
      {children != null && <View style={{ gap: 10 }}>{children}</View>}
    </View>
  );
}
