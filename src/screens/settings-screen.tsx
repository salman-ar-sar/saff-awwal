import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Platform, View } from 'react-native';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { showFailure } from '@/components/dialogs';
import { useOffsetText } from '@/components/hijri';
import { ListRow } from '@/components/list-row';
import { Notice } from '@/components/notice';
import { QueryView } from '@/components/query-view';
import { Screen } from '@/components/screen';
import { Segmented } from '@/components/segmented';
import { Sheet } from '@/components/sheet';
import { SwitchRow } from '@/components/switch-row';
import type { MethodId } from '@/core/calc';
import type { AlertPref, MasjidFacts, WidgetKind } from '@/core/types';
import type { AppSettings, Masjid } from '@/data/contract';
import { cropFirst, setCropFirst } from '@/data/crop-first';
import { useStore, useStoreQuery } from '@/hooks/store-provider';
import { useMasjidName } from '@/hooks/use-masjid-name';
import { restartApp, useLocale } from '@/i18n';
import { openingWhen, setOpeningWhen, type OpeningWhen } from '@/opening/once-a-day';
import { useReminders } from '@/services/reminders-hook';
import { widgetPort } from '@/services/widget';
import { spacing } from '@/theme';

import { PRAYERS } from './editor/draft';
import { HomeViewChoice } from './home-view-choice';

export function SettingsScreen() {
  const { t, restartNeeded } = useLocale();
  const store = useStore();
  const [restartFailed, setRestartFailed] = useState(false);
  const query = useStoreQuery('settings+masjids', async (s) => {
    const [settings, masjids] = await Promise.all([s.settings(), s.listMasjids()]);
    const active = masjids[0]; // the store lists the active masjid first
    return { settings, masjids, own: active && { masjid: active, facts: await s.facts(active.id), prefs: await s.alertPrefs(active.id) } };
  });
  const update = (patch: Partial<Omit<AppSettings, 'activeMasjidId'>>) => void store.updateSettings(patch).catch(() => showFailure(t, 'save'));

  return (
    <Screen tab title={t('settings.title')}>
      <QueryView query={query}>
        {({ settings, masjids, own }) => (
          <>
            <Card divided>
              <MasjidsRow masjids={masjids} />
              {own && <EstimatesRow {...own} />}
              {own && <HijriRow {...own} />}
              {own && <IqamaRow {...own} />}
              {own && <RemindersRow {...own} />}
              <ListRow title={t('ramadan.title')} detail={t('settings.ramadan')} onPress={() => router.push('/ramadan')} />
            </Card>
            <View style={{ gap: spacing.md }}>
              <Card divided>
                <Setting title={t('settings.theme')}>
                  <Segmented
                    label={t('settings.theme')} value={settings.theme} onChange={(theme) => update({ theme })}
                    choices={(['system', 'light', 'dark'] as const).map((value) => ({ value, label: t(`settings.theme.${value}`) }))}
                  />
                </Setting>
                <Setting title={t('settings.time')}>
                  <Segmented
                    label={t('settings.time')} value={settings.timeFormat} onChange={(timeFormat) => update({ timeFormat })}
                    choices={(['system', '12h', '24h'] as const).map((value) => ({ value, label: t(`settings.time.${value}`) }))}
                  />
                </Setting>
                <Setting title={t('settings.language')}>
                  <Segmented
                    label={t('settings.language')} value={settings.language} onChange={(language) => update({ language })}
                    choices={(['system', 'en', 'ar'] as const).map((value) => ({ value, label: t(`settings.language.${value}`) }))}
                  />
                </Setting>
                <OpeningSetting />
                <CropSetting />
              </Card>
              {restartNeeded && (
                <Notice title={t('settings.restart.title')}>
                  <AppText variant="label">{t(restartFailed ? 'settings.restart.failed' : 'settings.restart.body')}</AppText>
                  <Button title={t('settings.restart.now')} onPress={() => void restartApp().catch(() => setRestartFailed(true))} style={{ marginTop: spacing.sm }} />
                </Notice>
              )}
            </View>
            <View style={{ gap: spacing.md }}>
              <HomeViewChoice value={settings.homeView} onChange={(homeView) => update({ homeView })} />
              {own && <Card divided><WidgetRow /></Card>}
            </View>
            <View style={{ gap: spacing.md }}>
              <Card divided>
                <ListRow title={t('backup.title')} onPress={() => router.push('/backup')} />
                <ListRow title={t('credits.title')} onPress={() => router.push('/credits')} />
              </Card>
              <AppText variant="label" tone="muted" style={{ paddingHorizontal: spacing.lg }}>{t('settings.privacy')}</AppText>
            </View>
          </>
        )}
      </QueryView>
    </Screen>
  );
}

function OpeningSetting() {
  const { t } = useLocale();
  const [when, setWhen] = useState(openingWhen);
  const choose = (next: OpeningWhen) => {
    try {
      setOpeningWhen(next);
      setWhen(next);
    } catch {
      showFailure(t, 'save');
    }
  };
  return (
    <Setting title={t('settings.opening')}>
      <Segmented
        label={t('settings.opening')} value={when} onChange={choose}
        choices={(['daily', 'always'] as const).map((value) => ({ value, label: t(`settings.opening.${value}`) }))}
      />
    </Setting>
  );
}

function CropSetting() {
  const { t } = useLocale();
  const [on, setOn] = useState(cropFirst);
  const choose = (next: boolean) => {
    try {
      setCropFirst(next);
      setOn(next);
    } catch {
      showFailure(t, 'save');
    }
  };
  return <SwitchRow title={t('settings.crop')} detail={t('settings.crop.detail')} value={on} onChange={choose} />;
}

function MasjidsRow({ masjids }: { masjids: Masjid[] }) {
  const { t } = useLocale();
  const masjidName = useMasjidName();
  const [active, ...others] = masjids; // the store lists the active masjid first
  const name = active && masjidName(active);
  const detail = name === undefined ? null : others.length > 0 ? t('settings.masjids.more', { name, count: others.length }) : name;
  return <ListRow title={t('masjids.title')} detail={detail} onPress={() => router.push('/masjids')} />;
}

// For the masjid in use. The others have the same rows in their own menus.
interface Own { masjid: Masjid; facts: MasjidFacts; prefs: AlertPref[] }

function EstimatesRow({ masjid, facts }: Own) {
  const { t } = useLocale();
  const method = facts.follows?.method ?? facts.choices.method;
  const detail = masjid.latitude === null ? t('estimates.noLocation.title') : method ? t(`method.${method as MethodId}`) : t('estimates.auto');
  return <ListRow title={t('estimates.title')} detail={detail} onPress={() => router.push({ pathname: '/masjid/[id]/estimates', params: { id: masjid.id } })} />;
}

function HijriRow({ masjid }: Own) {
  const { t } = useLocale();
  const offset = useOffsetText()(masjid.hijriOffset);
  return <ListRow title={t('hijri.title')} detail={offset} onPress={() => router.push({ pathname: '/masjid/[id]/hijri', params: { id: masjid.id } })} />;
}

function IqamaRow({ masjid, facts }: Own) {
  const { t, formatTime } = useLocale();
  const rules = new Set(PRAYERS.map((p) => {
    const rule = facts.iqamaRules[p];
    if (rule?.kind === 'fixed') return t('iqama.fixed.at', { time: formatTime(rule.at) });
    return rule && rule.minutes !== null ? t('time.gap.spoken', { count: rule.minutes }) : t('iqama.last');
  }));
  const detail = rules.size === 1 ? [...rules][0] : t('settings.iqama.mixed');
  return <ListRow title={t('iqama.title')} detail={detail} onPress={() => router.push({ pathname: '/masjid/[id]/iqama', params: { id: masjid.id } })} />;
}

function RemindersRow({ prefs }: Own) {
  const { t, list } = useLocale();
  const { phone } = useReminders();
  const on = prefs.filter((p) => p.enabled).map((p) => p.alert);
  const names = [
    ...PRAYERS.filter((p) => on.includes(`${p}.adhan`) || on.includes(`${p}.iqama`)).map((p) => t(`prayer.${p}`)),
    ...(['suhoor', 'iftar', 'taraweeh'] as const).filter((kind) => on.includes(kind)).map((kind) => t(`alert.${kind}.title`)),
  ];
  const detail = phone && {
    unasked: t('settings.reminders.unasked'), denied: t('reminders.denied.title'), granted: list(names) || t('reminders.off.title'),
  }[phone.permission];
  return <ListRow title={t('reminders.title')} detail={detail} onPress={() => router.push('/reminders')} />;
}

const WIDGETS: readonly WidgetKind[] = ['next', 'day', 'slim', 'table'];

/** Android can offer the widgets itself. Everywhere else, how to add it. */
function WidgetRow() {
  const { t } = useLocale();
  const [sheet, setSheet] = useState<'kinds' | 'help' | null>(null);
  const open = async () => setSheet((await widgetPort.canPin().catch(() => false)) ? 'kinds' : 'help');
  const add = async (kind: WidgetKind) => {
    try {
      await widgetPort.pin(kind);
      setSheet(null);
    } catch {
      setSheet('help'); // some home screens say they can and then do not
    }
  };
  const steps = Platform.OS === 'ios' ? (['widget.hold', 'widget.ios.choose', 'widget.ios.find', 'widget.ios.lock'] as const)
    : (['widget.hold', 'widget.android.choose', 'widget.android.find'] as const);
  return (
    <>
      <ListRow title={t('widget.title')} detail={t('widget.detail')} onPress={() => void open()} />
      <Sheet visible={sheet !== null} title={t('widget.title')} onClose={() => setSheet(null)}>
        {sheet === 'kinds' ? (
          <Card divided>
            {WIDGETS.map((kind) => <ListRow key={kind} title={t(`widget.${kind}`)} detail={t(`widget.${kind}.detail`)} onPress={() => void add(kind)} />)}
          </Card>
        ) : steps.map((step) => <AppText key={step}>{t(step)}</AppText>)}
      </Sheet>
    </>
  );
}

function Setting({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={{ gap: 10, paddingHorizontal: spacing.lg, paddingTop: 12, paddingBottom: 14 }}>
      <AppText variant="bodyStrong" accessibilityRole="header">{title}</AppText>
      {children}
    </View>
  );
}
