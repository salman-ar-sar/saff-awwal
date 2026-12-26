import type { ReactNode } from 'react';
import { View } from 'react-native';

import { AppText } from '@/components/app-text';
import { spacing } from '@/theme';

export function Section({ title, body, children }: { title: string; body?: string; children: ReactNode }) {
  return (
    <View style={{ gap: spacing.sm }}>
      <AppText variant="heading">{title}</AppText>
      {body && <AppText variant="label" tone="muted">{body}</AppText>}
      {children}
    </View>
  );
}
