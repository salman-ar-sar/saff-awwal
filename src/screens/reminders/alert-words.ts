import { Platform } from 'react-native';

import { bundledSounds, resolveSound } from '@/alerts/sounds';
import type { AlertKind, AlertPref, Prayer } from '@/core/types';
import type { Sound } from '@/data/contract';
import { useLocale, type Translate } from '@/i18n';

/** iPhones decide this for themselves: there is nothing for the app to set. */
export const canSetVibration = Platform.OS === 'android';

export const PRAYERS: readonly Prayer[] = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
export const hasLead = (kind: AlertKind) => kind.endsWith('.iqama') || kind === 'suhoor' || kind === 'taraweeh';

export function alertName(t: Translate, kind: AlertKind): string {
  if (kind === 'suhoor' || kind === 'iftar' || kind === 'taraweeh') return t(`alert.${kind}.title`);
  const [prayer, part] = kind.split('.') as [Prayer, 'adhan' | 'iqama'];
  return t(part === 'adhan' ? `field.${prayer}` : `field.${prayer}Iqama`);
}

export const adhanReady = (which: 'adhan' | 'adhanFajr') => resolveSound(which, [], bundledSounds).issue === null;

export function soundName(t: Translate, key: string, own: Sound[]): string {
  if (key === 'silent' || key === 'beep' || key === 'adhan') return t(`alert.sound.${key}`);
  return own.find((s) => `custom:${s.id}` === key)?.title ?? t('alert.sound.beep');
}

/** "10 minutes before, Soft bell, Vibrates" */
export function useSummary() {
  const { t, list } = useLocale();
  return (pref: AlertPref, own: Sound[]) => list([
    hasLead(pref.alert) && (pref.leadMin > 0 ? t('reminders.lead', { count: pref.leadMin }) : t('reminders.lead.none')),
    soundName(t, pref.soundKey, own),
    canSetVibration && pref.vibrate && t('reminders.vibrates'),
  ]);
}
