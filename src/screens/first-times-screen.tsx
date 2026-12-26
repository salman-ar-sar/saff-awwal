import { router } from 'expo-router';
import { View } from 'react-native';

import { AppText } from '@/components/app-text';
import { Badge } from '@/components/badge';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { ListRow } from '@/components/list-row';
import { MasjidNotFound } from '@/components/masjid-not-found';
import { QueryView } from '@/components/query-view';
import { Screen } from '@/components/screen';
import type { Uuid } from '@/core/types';
import { useStoreQuery } from '@/hooks/store-provider';
import { useMasjidName } from '@/hooks/use-masjid-name';
import { useLocale } from '@/i18n';
import { spacing } from '@/theme';

export function FirstTimesScreen({ masjidId }: { masjidId: Uuid }) {
  const { t, list } = useLocale();
  const masjidName = useMasjidName();
  const query = useStoreQuery(`masjid:${masjidId}`, (s) => s.getMasjid(masjidId));
  if (query.status === 'ready' && !query.data) return <MasjidNotFound />;
  return (
    <Screen title={t('first.title')}>
      <QueryView query={query}>
        {(masjid) => (
          <>
            <AppText>{t('first.body', { name: masjid ? masjidName(masjid) : '' })}</AppText>
            <Card divided>
              <ListRow
                title={t('first.scan.title')}
                detail={t('first.scan.body')}
                badge={<Badge label={t('first.scan.recommended')} />}
                accessibilityLabel={list([t('first.scan.title'), t('first.scan.recommended'), t('first.scan.body')])}
                onPress={() => router.push({ pathname: '/masjid/[id]/scan', params: { id: masjidId, first: '1' } })}
              />
              <ListRow
                title={t('monthly.title')}
                detail={t('first.monthly.body')}
                onPress={() => router.push({ pathname: '/masjid/[id]/monthly', params: { id: masjidId, first: '1' } })}
              />
              <ListRow
                title={t('first.manual.title')}
                detail={t('first.manual.body')}
                onPress={() => router.push({ pathname: '/masjid/[id]/timetable', params: { id: masjidId, first: '1' } })}
              />
              <ListRow
                title={t('first.calculated.title')}
                detail={t('first.calculated.body')}
                onPress={() => router.push({ pathname: '/masjid/[id]/calculate', params: { id: masjidId } })}
              />
            </Card>
            <View style={{ marginTop: spacing.sm }}>
              <Button variant="quiet" title={t('first.skip')} onPress={() => router.dismissTo('/')} />
            </View>
          </>
        )}
      </QueryView>
    </Screen>
  );
}
