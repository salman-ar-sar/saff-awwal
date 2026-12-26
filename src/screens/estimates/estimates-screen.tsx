import { router } from 'expo-router';
import { useEffect, useState } from 'react';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { ChoiceList } from '@/components/choice-list';
import { confirm, showFailure } from '@/components/dialogs';
import { ListRow } from '@/components/list-row';
import { MasjidNotFound } from '@/components/masjid-not-found';
import { Notice } from '@/components/notice';
import { QueryView } from '@/components/query-view';
import { Screen } from '@/components/screen';
import { Sheet } from '@/components/sheet';
import { METHODS, type MethodId } from '@/core/calc';
import { engine } from '@/core/engine';
import type { CalcSettings, Follows, MasjidFacts, UserCalcChoices, Uuid } from '@/core/types';
import type { CalcPatch, Masjid } from '@/data/contract';
import { useStore, useStoreQuery } from '@/hooks/store-provider';
import { useMasjidName } from '@/hooks/use-masjid-name';
import { useLocale } from '@/i18n';
import { spacing } from '@/theme';

import { Advanced } from './advanced';
import { Section } from './section';

interface Loaded { masjid: Masjid; facts: MasjidFacts }

/**
 * What estimates use at present, with the automatic parts worked out. That can take a phone half a second, so it waits
 * until the choice just made has been drawn. Null until it is known.
 */
function useSettingsInUse(facts: MasjidFacts): CalcSettings | null {
  const [found, setFound] = useState<{ facts: MasjidFacts; settings: CalcSettings } | null>(null);
  useEffect(() => {
    if (facts.lat === null) return;
    const timer = setTimeout(() => {
      try {
        setFound({ facts, settings: engine.fit(facts).settings });
      } catch {
        // Nothing is shown as in use. This is the screen where a bad setting is put right, so it must stay open.
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [facts]);
  return found?.facts === facts ? found.settings : null;
}

export function EstimatesScreen({ masjidId }: { masjidId: Uuid }) {
  const query = useStoreQuery(`estimates:${masjidId}`, async (s): Promise<Loaded | null> => {
    const masjid = await s.getMasjid(masjidId);
    return masjid && { masjid, facts: await s.facts(masjidId) };
  });
  if (query.status !== 'ready') return <Screen><QueryView query={query}>{() => null}</QueryView></Screen>;
  return query.data ? <Estimates {...query.data} /> : <MasjidNotFound />;
}

function Estimates({ masjid, facts }: Loaded) {
  const { t } = useLocale();
  const now = useSettingsInUse(facts);
  const name = useMasjidName()(masjid);
  return (
    <Screen title={t('estimates.title')}>
      {masjid.latitude === null ? (
        <Notice title={t('estimates.noLocation.title')}>
          <AppText variant="label">{t('estimates.noLocation.body')}</AppText>
          <Button
            title={t('qibla.noLocation.action')} style={{ marginTop: spacing.sm }}
            onPress={() => router.push({ pathname: '/masjid/[id]/edit', params: { id: masjid.id } })}
          />
        </Notice>
      ) : (
        <>
          {facts.follows ? <Following masjidId={masjid.id} follows={facts.follows} name={name} /> : <AppText>{t('estimates.body', { name })}</AppText>}
          <Calculation following={facts.follows?.method ?? null} masjidId={masjid.id} choices={facts.choices} now={now} />
        </>
      )}
    </Screen>
  );
}

const AUTO = 'auto';
const HIGH_LATITUDE = ['middle_of_night', 'seventh_of_night', 'twilight_angle'] as const;

/** The method was confirmed from the masjid's own times, so it is not one of the choices below until the user leaves it. */
function Following({ masjidId, follows, name }: { masjidId: Uuid; follows: Follows; name: string }) {
  const { t } = useLocale();
  const store = useStore();
  const stop = () =>
    confirm({
      title: t('follow.stop.title'), body: t('follow.stop.body'), confirm: t('follow.stop'), cancel: t('action.cancel'),
      onConfirm: () => void store.unfollow(masjidId).catch(() => showFailure(t, 'save')),
    });
  return (
    <Notice title={t('follow.now', { name, method: t(`method.${follows.method as MethodId}`) })}>
      <AppText variant="label">{t(`follow.asr.${follows.asr}`)}</AppText>
      <AppText variant="label">{t('follow.now.body')}</AppText>
      <Button compact variant="secondary" title={t('follow.stop')} onPress={stop} style={{ alignSelf: 'flex-start', marginTop: spacing.sm }} />
    </Notice>
  );
}

function Calculation({ masjidId, following, choices, now }: { masjidId: Uuid; following: string | null; choices: UserCalcChoices; now: CalcSettings | null }) {
  const { t } = useLocale();
  const store = useStore();
  const [choosing, setChoosing] = useState(false);
  const save = (patch: CalcPatch) => store.setCalcChoices(masjidId, patch).then(() => true, () => {
    showFailure(t, 'save');
    return false;
  });
  /** What automatic comes to is known only while it is what is used. */
  const auto = (value: string | false | null) => ({
    value: AUTO, label: t('estimates.auto'), detail: value ? t('estimates.auto.now', { value }) : t('estimates.auto.detail'),
  } as const);
  const method = choices.method as MethodId | undefined;
  const methods = METHODS.map((m) => m.id).filter((id) => id !== 'custom' || method === 'custom');
  const autoMethod = auto(!method && now && t(`method.${now.method as MethodId}`));
  return (
    <>
      {!following && (
        <Card divided>
          <ListRow
            title={t('calc.method')} detail={method ? t(`method.${method}`) : `${autoMethod.label}. ${autoMethod.detail}`}
            onPress={() => setChoosing(true)}
          />
        </Card>
      )}
      {choosing && (
        <Sheet visible size="full" title={t('calc.method')} onClose={() => setChoosing(false)}>
          <ChoiceList
            label={t('calc.method')} value={method ?? AUTO}
            choices={[autoMethod, ...methods.map((value) => ({ value, label: t(`method.${value}`) }))]}
            onChange={(value) => {
              setChoosing(false);
              void save({ method: value === AUTO ? null : value });
            }}
          />
        </Sheet>
      )}
      {(following ?? method) === 'umm_al_qura' && (
        <Section title={t('estimates.ramadanIsha')} body={t('estimates.ramadanIsha.body')}>
          <ChoiceList
            label={t('estimates.ramadanIsha')} value={choices.ramadanIsha === undefined ? AUTO : choices.ramadanIsha ? 'on' : 'off'}
            choices={[
              { value: AUTO, label: t('estimates.auto'), detail: t('estimates.ramadanIsha.auto.detail') },
              { value: 'on', label: t('estimates.ramadanIsha.on') },
              { value: 'off', label: t('estimates.ramadanIsha.off') },
            ]}
            onChange={(value) => void save({ ramadanIsha: value === AUTO ? null : value === 'on' })}
          />
        </Section>
      )}
      {!following && (
        <Section title={t('calc.asr')}>
          <ChoiceList
            label={t('calc.asr')} value={choices.asr ?? AUTO}
            choices={[
              auto(!choices.asr && now && t(`calc.asr.${now.asr}`)),
              ...(['standard', 'hanafi'] as const).map((value) => ({ value, label: t(`calc.asr.${value}`), detail: t(`calc.asr.${value}.detail`) })),
            ]}
            onChange={(value) => void save({ asr: value === AUTO ? null : value })}
          />
        </Section>
      )}
      <Section title={t('estimates.highLatitude')} body={t('estimates.highLatitude.body')}>
        <ChoiceList
          label={t('estimates.highLatitude')} value={choices.highLatitude ?? AUTO}
          choices={[
            auto(!choices.highLatitude && now && t(`estimates.highLatitude.${now.highLatitude}`)),
            ...HIGH_LATITUDE.map((value) => ({ value, label: t(`estimates.highLatitude.${value}`), detail: t(`estimates.highLatitude.${value}.detail`) })),
          ]}
          onChange={(value) => void save({ highLatitude: value === AUTO ? null : value })}
        />
      </Section>
      {/* A new form when the saved angles change, so it always starts from what is saved. */}
      {!following && <Advanced key={JSON.stringify([choices.fajrAngle, choices.isha])} choices={choices} onSave={save} />}
    </>
  );
}
