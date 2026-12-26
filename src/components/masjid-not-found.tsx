import { router } from 'expo-router';

import { useLocale } from '@/i18n';

import { Button } from './button';
import { EmptyState } from './empty-state';
import { Screen } from './screen';

export function MasjidNotFound() {
  const { t } = useLocale();
  return (
    <Screen>
      <EmptyState title={t('error.notFound.title')} body={t('error.notFound.body')}>
        <Button title={t('error.notFound.action')} onPress={() => router.dismissTo('/')} />
      </EmptyState>
    </Screen>
  );
}
