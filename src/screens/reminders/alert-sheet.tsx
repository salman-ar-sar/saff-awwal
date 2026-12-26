import { useRef, useState } from 'react';

import { wording } from '@/alerts/wording';
import { AppText } from '@/components/app-text';
import { Card } from '@/components/card';
import { showFailure } from '@/components/dialogs';
import { Sheet } from '@/components/sheet';
import { SwitchRow } from '@/components/switch-row';
import { planner } from '@/core/alerts';
import type { AlertPref, ResolvedDay, Uuid } from '@/core/types';
import type { Sound } from '@/data/contract';
import { useStore } from '@/hooks/store-provider';
import { useNow } from '@/hooks/use-now';
import { useLocale } from '@/i18n';
import { Section } from '@/screens/estimates/section';

import { alertName, canSetVibration, hasLead } from './alert-words';
import { LeadStepper } from './lead-stepper';
import { SoundPicker } from './sound-picker';

/** One reminder. Every change is saved at once, so there is nothing to confirm. */
export function AlertSheet({ masjidId, saved, days, own, onClose }: { masjidId: Uuid; saved: AlertPref; days: ResolvedDay[]; own: Sound[]; onClose: () => void }) {
  const { t, formatTime } = useLocale();
  const store = useStore();
  const now = useNow();
  // Kept here too: quick taps come faster than the saved value returns, and adding a sound can take a while.
  const [pref, setPref] = useState(saved);
  const latest = useRef(saved);
  const change = (patch: Partial<AlertPref>) => {
    const before = latest.current;
    latest.current = { ...before, ...patch };
    setPref(latest.current);
    store.setAlertPref(masjidId, latest.current).catch(() => {
      latest.current = before;
      setPref(before);
      showFailure(t, 'save');
    });
  };
  const [next] = planner.plan(masjidId, days, [{ ...pref, enabled: true }], now, 1).alerts;
  return (
    <Sheet visible size="full" title={alertName(t, pref.alert)} onClose={onClose}>
      {next && (
        <Card>
          <AppText variant="label" tone="muted">{t('reminders.example')}</AppText>
          <AppText variant="lead">{wording(next, t, formatTime).body}</AppText>
        </Card>
      )}
      {hasLead(pref.alert) && (
        <Section title={t('reminders.lead.title')} body={pref.alert.endsWith('.iqama') ? t('reminders.lead.iqama') : undefined}>
          <LeadStepper value={pref.leadMin} onChange={(leadMin) => change({ leadMin })} />
          {pref.alert === 'dhuhr.iqama' && <AppText variant="label" tone="muted">{t('reminders.friday.body')}</AppText>}
        </Section>
      )}
      <Section title={t('reminders.sound')} body={pref.alert === 'fajr.adhan' ? t('reminders.sound.fajr') : undefined}>
        <SoundPicker value={pref.soundKey} own={own} fajr={pref.alert === 'fajr.adhan'} onChange={(soundKey) => change({ soundKey })} />
      </Section>
      {canSetVibration && <Card divided><SwitchRow title={t('reminders.vibrate')} value={pref.vibrate} onChange={(vibrate) => change({ vibrate })} /></Card>}
    </Sheet>
  );
}
