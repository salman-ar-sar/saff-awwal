import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { confirm, showFailure } from '@/components/dialogs';
import { EmptyState } from '@/components/empty-state';
import { ListRow } from '@/components/list-row';
import { QueryView } from '@/components/query-view';
import { Screen } from '@/components/screen';
import { Sheet } from '@/components/sheet';
import { SwitchRow } from '@/components/switch-row';
import type { AlertKind, AlertPref } from '@/core/types';
import { zone } from '@/core/zone';
import type { Masjid, MasjidStore, Sound } from '@/data/contract';
import { useStore, useStoreQuery } from '@/hooks/store-provider';
import { useMasjidName } from '@/hooks/use-masjid-name';
import { useResolvedDays } from '@/hooks/use-resolved-days';
import { useToday } from '@/hooks/use-today';
import { useLocale } from '@/i18n';
import { Section } from '@/screens/estimates/section';
import { forReminders, REMINDER_DAYS } from '@/services/reminders';
import { useReminders } from '@/services/reminders-hook';
import { spacing } from '@/theme';

import { AlertSheet } from './alert-sheet';
import { alertName, hasLead, PRAYERS, soundName, useSummary } from './alert-words';
import { deleteOwnSound } from './own-sounds';
import { SoundPicker } from './sound-picker';
import { Status } from './status';

interface Loaded { masjid: Masjid; prefs: AlertPref[]; own: Sound[]; taraweeh: boolean }

async function load(store: MasjidStore): Promise<Loaded | null> {
  const { activeMasjidId: id } = await store.settings();
  const masjid = id && (await store.getMasjid(id));
  if (!masjid) return null;
  const [prefs, own, ramadan] = await Promise.all([store.alertPrefs(id), store.listSounds(), store.ramadanPrefs(id)]);
  return { masjid, prefs, own, taraweeh: ramadan.taraweeh !== null };
}

export function RemindersScreen() {
  const { t } = useLocale();
  const query = useStoreQuery('reminders', load);
  return (
    <Screen title={t('reminders.title')}>
      <QueryView query={query}>
        {(data) => data ? <Reminders key={data.masjid.id} {...data} /> : (
          <EmptyState title={t('reminders.noMasjid.title')} body={t('reminders.noMasjid.body')}>
            <Button title={t('welcome.action')} onPress={() => router.push('/masjid/new')} />
          </EmptyState>
        )}
      </QueryView>
    </Screen>
  );
}

function Reminders({ masjid, prefs, own, taraweeh }: Loaded) {
  const { t, list } = useLocale();
  const store = useStore();
  const { phone } = useReminders();
  const name = useMasjidName()(masjid);
  const summary = useSummary();
  const [editing, setEditing] = useState<AlertKind | 'all' | null>(null);
  const days = useResolvedDays(masjid.id, zone.addDays(useToday(masjid.timezone), -1), REMINDER_DAYS);

  // The choices stay to be seen, but nothing should look switched on while the phone will not remind anyone.
  const waiting = phone !== null && phone.permission !== 'granted';
  const toggle = (pref: AlertPref, enabled: boolean) => void store.setAlertPref(masjid.id, { ...pref, enabled }).catch(() => showFailure(t, 'save'));
  /** The switch, and while it is on a row for its time and sound. */
  const rows = (kind: AlertKind, detail?: string) => {
    const pref = prefs.find((p) => p.alert === kind)!;
    const title = t(hasLead(kind) ? 'reminders.options' : kind === 'iftar' ? 'reminders.sound' : 'reminders.options.sound');
    const about = summary(pref, own);
    return [
      <SwitchRow key={kind} title={alertName(t, kind)} detail={detail} value={pref.enabled} disabled={waiting} onChange={(on) => toggle(pref, on)} />,
      pref.enabled && (
        <ListRow key={`${kind}.options`} title={title} detail={about} accessibilityLabel={`${alertName(t, kind)}: ${list([title, about])}`} onPress={() => setEditing(kind)} />
      ),
    ];
  };
  const pref = prefs.find((p) => p.alert === editing);
  return (
    <>
      <AppText>{t('reminders.body', { name })}</AppText>
      <Status masjid={masjid} anyOn={prefs.some((p) => p.enabled)} />
      {PRAYERS.map((prayer) => (
        <Section key={prayer} title={t(`prayer.${prayer}`)}>
          <Card divided>
            {rows(`${prayer}.adhan`)}
            {rows(`${prayer}.iqama`, prayer === 'dhuhr' ? t('reminders.friday') : undefined)}
          </Card>
        </Section>
      ))}
      <AppText variant="label" tone="muted">{t('reminders.noTime')}</AppText>
      <Section title={t('reminders.ramadan')} body={t('reminders.ramadan.body')}>
        <Card divided>
          {rows('suhoor')}
          {rows('iftar')}
          {rows('taraweeh', taraweeh ? undefined : t('reminders.taraweeh.missing'))}
        </Card>
      </Section>
      <Card divided>
        <SameSoundRow prefs={prefs} own={own} onPress={() => setEditing('all')} />
        <ListRow title={t('reminders.check')} detail={t('reminders.check.detail')} onPress={() => router.push('/reminders/check')} />
      </Card>
      {own.length > 0 && <OwnSounds own={own} />}

      {pref && (
        <AlertSheet masjidId={masjid.id} saved={pref} days={days.status === 'ready' ? forReminders(days.data) : []} own={own} onClose={() => setEditing(null)} />
      )}
      {editing === 'all' && <SameSoundSheet masjid={masjid} prefs={prefs} own={own} onClose={() => setEditing(null)} />}
    </>
  );
}

const common = (prefs: AlertPref[]) => (prefs.every((p) => p.soundKey === prefs[0]?.soundKey) ? prefs[0]!.soundKey : null);

function SameSoundRow({ prefs, own, onPress }: { prefs: AlertPref[]; own: Sound[]; onPress: () => void }) {
  const { t } = useLocale();
  const key = common(prefs);
  return <ListRow title={t('reminders.sound.all')} detail={key === null ? t('reminders.sound.all.mixed') : soundName(t, key, own)} onPress={onPress} />;
}

function SameSoundSheet({ masjid, prefs, own, onClose }: { masjid: Masjid; prefs: AlertPref[]; own: Sound[]; onClose: () => void }) {
  const { t } = useLocale();
  const store = useStore();
  const save = async (soundKey: string) => {
    try {
      for (const pref of prefs) if (pref.soundKey !== soundKey) await store.setAlertPref(masjid.id, { ...pref, soundKey });
    } catch {
      showFailure(t, 'save');
    }
  };
  return (
    <Sheet visible size="full" title={t('reminders.sound.all')} onClose={onClose}>
      <AppText>{t('reminders.sound.all.body')}</AppText>
      <SoundPicker value={common(prefs)} own={own} onChange={(key) => void save(key)} />
    </Sheet>
  );
}

function OwnSounds({ own }: { own: Sound[] }) {
  const { t } = useLocale();
  const store = useStore();
  const ask = (sound: Sound) => confirm({
    title: t('reminders.sound.delete.title', { name: sound.title }), body: t('reminders.sound.delete.body'), destructive: true,
    confirm: t('action.delete'), cancel: t('action.cancel'),
    onConfirm: () => void deleteOwnSound(store, sound.id).catch(() => showFailure(t, 'delete')),
  });
  return (
    <Section title={t('reminders.sound.own')}>
      <Card divided>
        {own.map((sound) => (
          <View key={sound.id} style={{ flexDirection: 'row', alignItems: 'center', paddingEnd: spacing.sm }}>
            <View style={{ flex: 1 }}><ListRow title={sound.title} /></View>
            <Button
              compact variant="danger" title={t('action.delete')} accessibilityLabel={t('reminders.sound.delete.for', { name: sound.title })}
              onPress={() => ask(sound)}
            />
          </View>
        ))}
      </Card>
    </Section>
  );
}
