import { router, usePreventRemove } from 'expo-router';
import { useEffect, useState } from 'react';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { ChoiceList } from '@/components/choice-list';
import { confirm, showFailure } from '@/components/dialogs';
import { MasjidNotFound } from '@/components/masjid-not-found';
import { QueryView } from '@/components/query-view';
import { Screen } from '@/components/screen';
import { Segmented } from '@/components/segmented';
import { SwitchRow } from '@/components/switch-row';
import { TextField } from '@/components/text-field';
import type { Uuid } from '@/core/types';
import type { RamadanSettings } from '@/data/contract';
import { afterDrawn } from '@/hooks/after-drawn';
import { useStore, useStoreQuery } from '@/hooks/store-provider';
import { useLocale } from '@/i18n';
import { Section } from '@/screens/estimates/section';

import { formOf, periodOf, readForm, type Form } from './settings-form';

export function RamadanSettingsScreen({ masjidId }: { masjidId: Uuid }) {
  const { t } = useLocale();
  const query = useStoreQuery(`ramadan:prefs:${masjidId}`, async (s) =>
    (await s.getMasjid(masjidId)) && { prefs: await s.ramadanPrefs(masjidId), preview: (await s.settings()).ramadanPreview ?? false });
  if (query.status !== 'ready') return <Screen title={t('ramadan.settings')}><QueryView query={query}>{() => null}</QueryView></Screen>;
  return query.data ? <Settings masjidId={masjidId} {...query.data} /> : <MasjidNotFound />;
}

function Settings({ masjidId, prefs, preview }: { masjidId: Uuid; prefs: RamadanSettings; preview: boolean }) {
  const { t, clock } = useLocale();
  const store = useStore();
  const [saved] = useState(() => formOf(prefs, clock));
  const [form, setForm] = useState<Form>(saved);
  const [tried, setTried] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [done, setDone] = useState(false);
  const set = (change: Partial<Form>) => setForm((f) => ({ ...f, ...change }));
  const { errors, patch } = readForm(form, clock);
  const dirty = JSON.stringify(form) !== JSON.stringify(saved);

  usePreventRemove(dirty && !done && !leaving, ({ repeat }) =>
    confirm({
      title: t('editor.discard.title'), body: t('form.discard.body'), destructive: true,
      confirm: t('editor.discard.confirm'), cancel: t('editor.discard.stay'),
      onConfirm: () => {
        setLeaving(true);
        afterDrawn(repeat);
      },
    }));
  // After the guard above has been lifted, not in the same step.
  useEffect(() => {
    if (done) afterDrawn(() => router.back());
  }, [done]);

  const save = () => {
    setTried(true);
    if (patch) store.setRamadanPrefs(masjidId, patch).then(() => setDone(true), () => showFailure(t, 'save'));
  };

  return (
    <Screen title={t('ramadan.settings')} footer={<Button title={t('action.save')} onPress={save} />}>
      <Section title={t('ramadan.suhoor')} body={t('ramadan.suhoorBefore.body')}>
        <TextField
          label={t('ramadan.suhoorBefore')} value={form.suhoor} onChangeText={(suhoor) => set({ suhoor })} keyboardType="number-pad" ltr
          error={tried && errors.suhoor ? t('ramadan.suhoorBefore.error') : null}
        />
      </Section>
      <Section title={t('ramadan.taraweeh')}>
        <ChoiceList
          label={t('ramadan.taraweeh')} value={form.kind} onChange={(kind) => set({ kind })}
          choices={[
            { value: 'none', label: t('time.empty') },
            { value: 'fixed', label: t('ramadan.taraweeh.fixed') },
            { value: 'after_isha', label: t('ramadan.taraweeh.after') },
          ]}
        />
        {form.kind === 'fixed' && (
          <>
            <TextField
              label={t('ramadan.taraweeh.time')} hint={t('ramadan.taraweeh.time.hint')} value={form.time} ltr
              keyboardType="numbers-and-punctuation" onChangeText={(time) => set({ time })}
              error={tried && errors.time ? t('ramadan.taraweeh.time.error') : null}
            />
            {clock === '12h' && (
              <Segmented
                label={t('picker.period')} value={periodOf(form, clock)} onChange={(period) => set({ period })}
                choices={[{ value: 'am', label: t('picker.am') }, { value: 'pm', label: t('picker.pm') }]}
              />
            )}
          </>
        )}
        {form.kind === 'after_isha' && (
          <TextField
            label={t('ramadan.taraweeh.minutes')} value={form.after} onChangeText={(after) => set({ after })} keyboardType="number-pad" ltr
            error={tried && errors.after ? t('ramadan.taraweeh.minutes.error') : null}
          />
        )}
      </Section>
      <Section title={t('ramadan.rakatsTitle')}>
        <ChoiceList
          label={t('ramadan.rakatsTitle')} value={form.rakats} onChange={(rakats) => set({ rakats })}
          choices={[
            { value: 'none', label: t('ramadan.rakats.hidden') },
            { value: '8', label: t('ramadan.rakats', { count: 8 }) },
            { value: '20', label: t('ramadan.rakats', { count: 20 }) },
          ]}
        />
      </Section>
      <TextField label={t('ramadan.notes')} optional multiline value={form.notes} onChangeText={(notes) => set({ notes })} />
      <Card divided>
        <SwitchRow
          title={t('ramadan.preview')} detail={t('ramadan.preview.detail')} value={preview}
          onChange={(ramadanPreview) => void store.updateSettings({ ramadanPreview }).catch(() => showFailure(t, 'save'))}
        />
      </Card>
      {tried && !patch && <AppText variant="label" tone="danger" accessibilityLiveRegion="polite">{t('ramadan.fix')}</AppText>}
    </Screen>
  );
}
