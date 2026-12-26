import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { ChoiceList } from '@/components/choice-list';
import { minutesBetween } from '@/components/day-table';
import { showFailure } from '@/components/dialogs';
import { ListRow } from '@/components/list-row';
import { MasjidNotFound } from '@/components/masjid-not-found';
import { Notice } from '@/components/notice';
import { QueryView } from '@/components/query-view';
import { Screen } from '@/components/screen';
import { Sheet } from '@/components/sheet';
import { TextField } from '@/components/text-field';
import type { IqamaRule, Prayer, ServiceDate, Uuid } from '@/core/types';
import type { Masjid } from '@/data/contract';
import { useStore, useStoreQuery } from '@/hooks/store-provider';
import { useMasjidName } from '@/hooks/use-masjid-name';
import { useToday } from '@/hooks/use-today';
import { useLocale } from '@/i18n';
import { NumberPad } from '@/screens/editor/number-pad';
import { useNumberPad } from '@/screens/editor/use-number-pad';
import { parseCoordinate } from '@/screens/masjid/masjid-form';
import { loadTimes, type MasjidTimes } from '@/services/resolved-days';
import { spacing } from '@/theme';

import { SuggestionNotice } from './suggestion';

const TARGETS = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha', 'khutbah'] as const;
type Target = (typeof TARGETS)[number];
type FieldOf = `${Prayer}Iqama` | 'khutbah';
const fieldOf = (target: Target): FieldOf => (target === 'khutbah' ? target : `${target}Iqama`);
const targetOf = (field: string) => field.replace('Iqama', '') as Target;
const LONGEST_GAP = 90; // past this the validator asks whether it is a slip

export function IqamaScreen({ masjidId }: { masjidId: Uuid }) {
  const query = useStoreQuery(`iqama:${masjidId}`, async (s) => {
    const masjid = await s.getMasjid(masjidId);
    return masjid && { masjid, times: await loadTimes(s, masjidId) };
  });
  if (query.status !== 'ready') return <Screen><QueryView query={query}>{() => null}</QueryView></Screen>;
  return query.data ? <Rules {...query.data} /> : <MasjidNotFound />;
}

function Rules({ masjid, times }: { masjid: Masjid; times: MasjidTimes }) {
  const { t, formatTime } = useLocale();
  const store = useStore();
  const name = useMasjidName()(masjid);
  const today: ServiceDate = useToday(masjid.timezone);
  const [choosing, setChoosing] = useState<Target | null>(null);
  const rules = times.facts.iqamaRules;
  const day = times.on(today);
  const usual = times.withChanges(today, {});
  const save = async (target: Target, rule: IqamaRule | null) => {
    try {
      await store.setIqamaRule(masjid.id, target, rule);
      return true;
    } catch {
      showFailure(t, 'save');
      return false;
    }
  };
  const fixed = Object.fromEntries(TARGETS.flatMap((target) => {
    const rule = rules[target];
    return rule?.kind === 'fixed' ? [[fieldOf(target), rule.at]] : [];
  }));
  const { pad, open } = useNumberPad({
    times: fixed, order: [],
    context: { adhan: Object.fromEntries(Object.entries(day.adhan).map(([event, time]) => [event, time?.at ?? null])) },
    onSet: (field, at) => void save(targetOf(field), at === undefined ? null : { kind: 'fixed', at }),
  });

  const describe = (target: Target): string => {
    const rule = rules[target];
    if (rule?.kind === 'fixed') return t('iqama.fixed.at', { time: formatTime(rule.at) });
    if (rule && rule.minutes !== null && target !== 'khutbah') return t('time.gap.spoken', { count: rule.minutes });
    // What that comes to today. A change for one day is not the rule.
    if (target === 'khutbah') {
      const khutbah = usual.jumuah?.khutbah;
      return khutbah ? t('iqama.khutbah.last.now', { time: formatTime(khutbah.at) }) : t('iqama.khutbah.last');
    }
    const minutes = minutesBetween(usual.adhan[target], usual.iqama[target]);
    return minutes === null ? t('iqama.last') : t('iqama.last.now', { count: minutes });
  };
  /** Today's Adhan, when a fixed time falls before it. */
  const early = (target: Target) => {
    const rule = rules[target];
    const adhan = day.adhan[target === 'khutbah' ? 'dhuhr' : target];
    return target !== 'khutbah' && rule?.kind === 'fixed' && adhan && rule.at < adhan.at ? adhan.at : null;
  };
  const title = (target: Target) => t(target === 'khutbah' ? 'field.khutbah' : `prayer.${target}`);

  return (
    <Screen title={t('iqama.title')} dock={pad && <NumberPad pad={pad} date={today} estimated={false} gap={null} />}>
      <AppText>{t('iqama.body', { name })}</AppText>
      {masjid.latitude === null && (
        <Notice title={t('estimates.noLocation.title')}>
          <AppText variant="label">{t('estimates.noLocation.body')}</AppText>
          <Button
            title={t('qibla.noLocation.action')} style={{ marginTop: spacing.sm }}
            onPress={() => router.push({ pathname: '/masjid/[id]/edit', params: { id: masjid.id } })}
          />
        </Notice>
      )}
      {times.suggestions().map((s) => <SuggestionNotice key={s.prayer} masjidId={masjid.id} suggestion={s} />)}
      <Card divided>
        {TARGETS.map((target) => {
          const before = early(target);
          return (
            <View key={target}>
              <ListRow title={title(target)} detail={describe(target)} onPress={() => setChoosing(target)} />
              {before !== null && (
                <AppText variant="label" tone="warning" style={{ paddingHorizontal: spacing.lg, paddingBottom: spacing.md }}>
                  {t('iqama.fixed.early', { time: formatTime(before) })}
                </AppText>
              )}
            </View>
          );
        })}
      </Card>
      {choosing && (
        <RuleSheet
          title={title(choosing)} khutbah={choosing === 'khutbah'} rule={rules[choosing] ?? null}
          onSave={(rule) => save(choosing, rule)} onClose={() => setChoosing(null)}
          onFixed={() => {
            setChoosing(null);
            open(fieldOf(choosing));
          }}
        />
      )}
    </Screen>
  );
}

type Kind = 'last' | 'gap' | 'fixed';

function RuleSheet({ title, khutbah, rule, onSave, onFixed, onClose }: {
  title: string; khutbah: boolean; rule: IqamaRule | null;
  onSave: (rule: IqamaRule | null) => Promise<boolean>;
  /** A clock time is typed on the number pad, which belongs to the screen. */
  onFixed: () => void;
  onClose: () => void;
}) {
  const { t, formatTime } = useLocale();
  const now: Kind = rule?.kind === 'fixed' ? 'fixed' : rule && rule.minutes !== null && !khutbah ? 'gap' : 'last';
  const [kind, setKind] = useState(now);
  const [minutes, setMinutes] = useState(rule?.kind === 'gap' && rule.minutes !== null ? String(rule.minutes) : '');
  const [tried, setTried] = useState(false);
  const typed = parseCoordinate(minutes, LONGEST_GAP);
  const gap = typed !== null && typed >= 0 && Number.isInteger(typed) ? typed : null;

  const saveAndClose = async (next: IqamaRule | null) => {
    if (await onSave(next)) onClose();
  };
  const choose = (next: Kind) => {
    if (next === 'fixed') return onFixed();
    setKind(next);
    if (next === 'last') void saveAndClose(null);
  };
  const choices = [
    { value: 'last', label: t(khutbah ? 'iqama.khutbah.last' : 'iqama.last'), detail: t(khutbah ? 'iqama.khutbah.last.detail' : 'iqama.last.detail') },
    ...(khutbah ? [] : [{ value: 'gap', label: t('iqama.gap'), detail: t('iqama.gap.detail') } as const]),
    { value: 'fixed', label: t('iqama.fixed'), detail: rule?.kind === 'fixed' ? t('iqama.fixed.at', { time: formatTime(rule.at) }) : t('iqama.fixed.detail') },
  ] as const;
  return (
    <Sheet visible title={title} onClose={onClose}>
      <ChoiceList label={title} choices={choices} value={kind} onChange={choose} />
      {kind === 'gap' && (
        <>
          <TextField
            label={t('iqama.gap.minutes')} ltr keyboardType="number-pad" value={minutes} onChangeText={setMinutes}
            error={tried && gap === null ? t('iqama.gap.error') : null}
          />
          <Button title={t('iqama.gap.save')} onPress={() => (gap === null ? setTried(true) : void saveAndClose({ kind: 'gap', minutes: gap }))} />
        </>
      )}
      {kind === 'fixed' && <Button variant="secondary" title={t('iqama.fixed.change')} onPress={onFixed} />}
    </Sheet>
  );
}
