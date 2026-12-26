import type { ReactNode } from 'react';
import { ActivityIndicator, View } from 'react-native';

import type { Query } from '@/hooks/store-provider';
import { useLocale } from '@/i18n';
import { spacing, useColors } from '@/theme';

import { Button } from './button';
import { EmptyState } from './empty-state';

/** Loading, failed and ready, the same way on every screen. */
export function QueryView<T>({ query, children }: { query: Query<T>; children: (data: T) => ReactNode }) {
  const { t } = useLocale();
  const colors = useColors();
  if (query.status === 'ready') return children(query.data);
  if (query.status === 'loading') {
    return (
      <View style={{ padding: spacing.xxl }} accessibilityRole="progressbar" accessible accessibilityLabel={t('common.loading')}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }
  return (
    <EmptyState title={t('error.load.title')} body={t('error.load.body')}>
      <Button title={t('action.tryAgain')} onPress={query.retry} />
    </EmptyState>
  );
}
