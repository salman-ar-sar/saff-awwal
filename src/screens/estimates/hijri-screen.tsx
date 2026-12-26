import { AppText } from '@/components/app-text';
import { Card } from '@/components/card';
import { showFailure } from '@/components/dialogs';
import { HijriOffsetChoices } from '@/components/hijri';
import { MasjidNotFound } from '@/components/masjid-not-found';
import { QueryView } from '@/components/query-view';
import { Screen } from '@/components/screen';
import { SwitchRow } from '@/components/switch-row';
import type { MasjidFacts, Uuid } from '@/core/types';
import type { Masjid } from '@/data/contract';
import { useStore, useStoreQuery } from '@/hooks/store-provider';
import { useMasjidName } from '@/hooks/use-masjid-name';
import { useLocale } from '@/i18n';

export function HijriScreen({ masjidId }: { masjidId: Uuid }) {
  const query = useStoreQuery(`masjid:${masjidId}`, (s) => s.getMasjid(masjidId));
  if (query.status !== 'ready') return <Screen><QueryView query={query}>{() => null}</QueryView></Screen>;
  return query.data ? <Hijri masjid={query.data} /> : <MasjidNotFound />;
}

function Hijri({ masjid }: { masjid: Masjid }) {
  const { t } = useLocale();
  const store = useStore();
  const name = useMasjidName()(masjid);
  const save = (change: Partial<MasjidFacts['hijri']>) =>
    void store.setHijri(masjid.id, { offset: masjid.hijriOffset, advanceAtMaghrib: masjid.hijriAdvanceAtMaghrib, ...change }).catch(() => showFailure(t, 'save'));
  return (
    <Screen title={t('hijri.title')}>
      <AppText>{t('hijri.body', { name })}</AppText>
      <HijriOffsetChoices masjid={masjid} offset={masjid.hijriOffset} onChange={(offset) => save({ offset })} />
      <Card divided>
        <SwitchRow
          title={t('hijri.maghrib')} detail={t('hijri.maghrib.detail')} value={masjid.hijriAdvanceAtMaghrib}
          onChange={(advanceAtMaghrib) => save({ advanceAtMaghrib })}
        />
      </Card>
    </Screen>
  );
}
