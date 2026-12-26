import { getCalendars, getLocales } from 'expo-localization';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { ChoiceList } from '@/components/choice-list';
import { ErrorText } from '@/components/error-text';
import { MasjidNotFound } from '@/components/masjid-not-found';
import { QueryView } from '@/components/query-view';
import { Screen } from '@/components/screen';
import { METHODS, suggestMethod, type MethodId } from '@/core/calc';
import type { CalcSettings, Uuid } from '@/core/types';
import { sameZone } from '@/core/zone';
import type { Masjid } from '@/data/contract';
import { useStoreQuery } from '@/hooks/store-provider';
import { useMasjidName } from '@/hooks/use-masjid-name';
import { useLocale } from '@/i18n';
import { spacing } from '@/theme';

type NamedMethod = Exclude<MethodId, 'custom'>;

/** The method and the Asr rule belong to the masjid, so the app points at a likely one but never picks it. */
export function CalculateScreen({ masjidId }: { masjidId: Uuid }) {
  const query = useStoreQuery(`masjid:${masjidId}`, (s) => s.getMasjid(masjidId));
  if (query.status !== 'ready') return <Screen><QueryView query={query}>{() => null}</QueryView></Screen>;
  return query.data ? <Choices masjid={query.data} /> : <MasjidNotFound />;
}

function Choices({ masjid }: { masjid: Masjid }) {
  const { t } = useLocale();
  const masjidName = useMasjidName();
  const [method, setMethod] = useState<NamedMethod | null>(null);
  const [asr, setAsr] = useState<CalcSettings['asr'] | null>(null);
  const [tried, setTried] = useState(false);
  // The phone's region says something about the masjid only when they share a timezone.
  const [suggested] = useState(() => {
    const nearby = sameZone(getCalendars()[0]?.timeZone, masjid.timezone);
    const { suggestion, basis } = suggestMethod(nearby ? (getLocales()[0]?.regionCode ?? null) : null);
    return basis === 'country' ? suggestion : null;
  });
  const methods = METHODS.map((m) => m.id)
    .filter((id): id is NamedMethod => id !== 'custom')
    .sort((a, b) => Number(b === suggested) - Number(a === suggested));

  const fill = () => {
    if (!method || !asr) return setTried(true);
    router.push({ pathname: '/masjid/[id]/timetable', params: { id: masjid.id, first: '1', method, asr } });
  };
  return (
    <Screen
      title={t('calc.title')}
      footer={
        <>
          {tried && !method && <ErrorText>{t('calc.method.choose')}</ErrorText>}
          {tried && !asr && <ErrorText>{t('calc.asr.choose')}</ErrorText>}
          <Button title={t('calc.fill')} onPress={fill} />
        </>
      }
    >
      <AppText>{t('calc.body', { name: masjidName(masjid) })}</AppText>
      <View style={{ gap: spacing.sm }}>
        <AppText variant="heading">{t('calc.asr')}</AppText>
        <ChoiceList
          label={t('calc.asr')}
          value={asr}
          onChange={setAsr}
          choices={(['standard', 'hanafi'] as const).map((value) => ({ value, label: t(`calc.asr.${value}`), detail: t(`calc.asr.${value}.detail`) }))}
        />
      </View>
      <View style={{ gap: spacing.sm }}>
        <AppText variant="heading">{t('calc.method')}</AppText>
        <ChoiceList
          label={t('calc.method')}
          value={method}
          onChange={setMethod}
          choices={methods.map((value) => ({ value, label: t(`method.${value}`), detail: value === suggested ? t('calc.method.suggested') : null }))}
        />
      </View>
    </Screen>
  );
}
