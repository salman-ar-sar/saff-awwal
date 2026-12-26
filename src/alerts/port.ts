import * as Notifications from 'expo-notifications';
import { AndroidAudioContentType, AndroidAudioUsage, AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';

import type { AlertPort, EpochMs, NativeAlert } from '@/core/types';
import type { Translate } from '@/i18n/translate';

import { alertSounds, clockChanges } from './native';
import { resolveSound, type CustomSound } from './sounds';

/** iOS keeps the 64 soonest and silently loses the rest. Android stops an app at 500 alarms; seven days need at most 92. */
export const ALERT_CAP = Platform.OS === 'ios' ? 64 : 200;
export const EDIT_ACTION = 'editTimes';
const CATEGORY = 'saffAlert';
const TEST_ID = 'saffTest';

/**
 * Android fixes a channel's sound and vibration when it is made, even after deleting it, so a change to how channels are
 * made needs a new version here.
 */
const CHANNEL_FAMILY = 'saff.';
const CHANNEL_VERSION = `${CHANNEL_FAMILY}v1.`;
export const channelId = (soundKey: string, vibrate: boolean) => `${CHANNEL_VERSION}${soundKey}.${vibrate ? 'vibrate' : 'still'}`;

// Reminders show while the app is open too.
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

export interface PendingAlert { id: string; hash: string | null; fireAt: EpochMs | null; title: string | null; body: string | null }
export interface PhoneAlerts extends AlertPort {
  /** For diagnostics. */
  list(): Promise<PendingAlert[]>;
  /** Sounds in about 3 seconds. On an iPhone already holding 64, the furthest reminder gives way until the next refresh. */
  test(soundKey: string, vibrate: boolean): Promise<void>;
  /** Run after a refresh: forgets channels nothing uses any more. */
  tidy(): Promise<void>;
}

const readData = (data: Record<string, unknown> | undefined) => ({
  hash: typeof data?.hash === 'string' ? data.hash : null,
  fireAt: typeof data?.fireAt === 'number' ? data.fireAt : null,
});

/** `sounds` are the user's own that are really on the phone (see checkCustomSounds). */
export function createAlertPort(t: Translate, sounds: CustomSound[]): PhoneAlerts {
  const android = Platform.OS === 'android';
  const ready = new Map<string, Promise<unknown>>();
  /** Once per port; a failure is tried again at the next alert. */
  const once = (key: string, make: () => Promise<unknown>) => {
    const made = ready.get(key) ?? make().catch((error: unknown) => {
      ready.delete(key);
      throw error;
    });
    ready.set(key, made);
    return made;
  };

  const category = () => once('category', () => Notifications.setNotificationCategoryAsync(CATEGORY, [
    { identifier: EDIT_ACTION, buttonTitle: t('alert.action.edit'), options: { opensAppToForeground: true } },
  ]));

  const channel = (soundKey: string, vibrate: boolean) => {
    const id = channelId(soundKey, vibrate);
    return once(id, () => {
      const { file, title } = resolveSound(soundKey, sounds);
      const own = soundKey.startsWith('custom:');
      const sound = own ? t('alert.sound.custom', { title: title ?? '' }) : t(`alert.sound.${soundKey as 'silent' | 'beep' | 'adhan' | 'adhanFajr'}`);
      const name = vibrate ? t('alert.channel.vibrate', { sound }) : sound;
      if (own && file) {
        if (!alertSounds) throw new Error('AlertSounds is missing from this build');
        return alertSounds.createChannel(id, name, file, vibrate);
      }
      return Notifications.setNotificationChannelAsync(id, {
        name, importance: AndroidImportance.HIGH, sound: file, enableVibrate: vibrate, showBadge: false,
        audioAttributes: { usage: AndroidAudioUsage.NOTIFICATION, contentType: AndroidAudioContentType.SONIFICATION },
      });
    });
  };

  async function schedule(a: NativeAlert, categoryIdentifier?: string) {
    const { key, file } = resolveSound(a.soundKey, sounds);
    if (android) await channel(key, a.vibrate);
    await Notifications.scheduleNotificationAsync({
      identifier: a.id,
      content: {
        title: a.title, body: a.body, data: { hash: a.hash, fireAt: a.fireAt }, categoryIdentifier,
        // On Android the channel decides what is heard; this only says whether anything is. The user's own sound is
        // not built in, so naming it would log an error for nothing.
        sound: android ? file !== null : (file ?? false),
        ...(android && a.vibrate && { vibrate: [0, 250, 250, 250] }),
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE, date: a.fireAt,
        // Falls back to an inexact alarm by itself where exact ones are not allowed.
        ...(android && { channelId: channelId(key, a.vibrate), delivery: 'alarmClock' as const }),
      },
    });
  }

  async function list(): Promise<PendingAlert[]> {
    const held = await Notifications.getAllScheduledNotificationsAsync();
    return held.filter((r) => r.identifier !== TEST_ID).map(({ identifier, content }) => ({
      id: identifier, ...readData(content.data), title: content.title, body: content.body,
    }));
  }

  return {
    list,
    pending: async () => (await list()).map(({ id, hash }) => ({ id, hash })),
    async put(a) {
      // The phone drops these without a word, and a dropped alert must not count as set.
      if (a.fireAt <= Date.now()) throw new Error('already_past');
      await category();
      await schedule(a, a.id.endsWith('|openApp') ? undefined : CATEGORY);
    },
    async cancel(ids) {
      const failed: string[] = [];
      for (const id of ids) {
        try {
          await Notifications.cancelScheduledNotificationAsync(id);
        } catch {
          failed.push(id);
        }
      }
      return { failed };
    },
    async capability() {
      const { granted, canAskAgain } = await Notifications.getPermissionsAsync();
      const exact = !android || (await Notifications.getExactAlarmPermissionsAsync()).granted;
      // Android 13 reports "denied" before it was ever asked, so go by whether asking would still show a prompt.
      return { permission: granted ? 'granted' : canAskAgain ? 'unasked' : 'denied', exact };
    },
    async test(soundKey, vibrate) {
      const { key } = resolveSound(soundKey, sounds);
      await schedule({
        id: TEST_ID, fireAt: Date.now() + 3000, title: t('alert.test.title'), body: t('alert.test.body'), soundKey: key, vibrate, hash: '',
      });
    },
    async tidy() {
      if (!android) return;
      const gone = (id: string) => !id.startsWith(CHANNEL_VERSION)
        || (id.includes('custom:') && !sounds.some((s) => id.includes(`custom:${s.id}.`)));
      for (const { id } of await Notifications.getNotificationChannelsAsync()) {
        if (id.startsWith(CHANNEL_FAMILY) && gone(id)) await Notifications.deleteNotificationChannelAsync(id);
      }
    },
  };
}

/** Shows the phone's own prompt, if it still can. True when reminders may be shown. */
export async function askPermission(): Promise<boolean> {
  const { granted } = await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowSound: true, allowBadge: false } });
  return granted;
}

/** Android's "Alarms & reminders" switch. Read capability() again when the app is next in front: this never says. */
export function openExactAlarmSettings(): void {
  if (Platform.OS === 'android') void Notifications.requestExactAlarmPermissionsAsync().catch(() => {});
}

/**
 * Call once at each start, before the first refresh. Android drops alarms on a force stop, and when exact alarms are
 * switched off, but the saved list still shows them as set.
 */
export async function rearm(): Promise<void> {
  await clockChanges?.rearm();
}
