/// <reference types="jest" />
/// <reference types="node" />
// Tests only: the real routes, on a real in-memory database.
import { fireEvent, screen, userEvent } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';
import { join } from 'node:path';
import { useEffect, useState } from 'react';
import { Alert, Dimensions, View, type AlertButton } from 'react-native';

import type { SaveDay } from '@/core/types';
import type { MasjidDetails } from '@/data/contract';
import { createTestStore, type TestStore } from '@/data/testing';

// The root layout listens for notifications, which Jest has no phone for. Nothing is allowed or set here.
jest.mock('expo-notifications', () => ({
  AndroidAudioContentType: {}, AndroidAudioUsage: {}, AndroidImportance: {}, SchedulableTriggerInputTypes: {}, DEFAULT_ACTION_IDENTIFIER: 'default',
  setNotificationHandler: () => undefined,
  getLastNotificationResponse: () => null,
  addNotificationResponseReceivedListener: () => ({ remove: () => undefined }),
  getPermissionsAsync: async () => ({ granted: false, canAskAgain: true, status: 'undetermined' }),
  getExactAlarmPermissionsAsync: async () => ({ granted: false }),
  getAllScheduledNotificationsAsync: async () => [],
  getNotificationChannelsAsync: async () => [],
}));

/** What the phone's rotation sensor reads. All zeros, as on a phone without a compass, unless a test says otherwise. */
export const motion = { qx: 0, qy: 0, qz: 0, qw: 0, yaw: 0, pitch: 0, roll: 0, interfaceOrientation: 0 };

/**
 * Reanimated 4 cannot start in Jest without its own module resolver, so expo-router's test library quietly leaves an
 * empty object in its place. This fills in what the app uses. Animations are at their end at once.
 */
function useSharedValue<T>(initial: T) {
  const [shared] = useState(() => {
    const it = { value: initial, get: () => it.value, set: (next: T) => void (it.value = next) };
    return it;
  });
  return shared;
}
const reanimated = jest.requireMock<Record<string, unknown>>('react-native-reanimated');
if (!reanimated.useSharedValue) {
  Object.assign(reanimated, {
    __esModule: true, default: { View }, useSharedValue,
    useAnimatedStyle: (style: () => object) => style(),
    withTiming: (to: number) => to,
    cancelAnimation: () => undefined,
    Easing: { linear: (x: number) => x },
    SensorType: { ROTATION: 5 },
    IOSReferenceFrame: { XMagneticNorthZVertical: 2 },
    useAnimatedSensor: () => ({ sensor: { value: motion } }),
    useAnimatedReaction: (read: () => unknown, react: (now: unknown) => void) => useEffect(() => react(read())),
  });
}

let store: TestStore;
export const appStore = () => store;

/** Friday 25 December 2026, 09:00 in London. */
export const TODAY = '2026-12-25';
export const NOW = Date.UTC(2026, 11, 25, 9);

export const details = (over: Partial<MasjidDetails> = {}): MasjidDetails => ({
  name: 'Masjid Noor', nameAr: 'مسجد النور', city: 'London', country: 'United Kingdom', timezone: 'Europe/London',
  latitude: 51.5, longitude: -0.12, locationSource: 'manual', notes: null, ...over,
});

/** No location, so nothing can be estimated for it. */
export const unplaced = { latitude: null, longitude: null, locationSource: null } as const;

const hm = (h: number, m: number) => h * 60 + m;
/** Close to calculation for London in late December, so a plain save raises no warning. */
export const day = (date: string, over: Partial<SaveDay> = {}): SaveDay => ({
  date, source: 'manual', estimatedAdhans: [], acceptedWarnings: [], ifExists: 'stop',
  adhan: { fajr: hm(6, 15), sunrise: hm(8, 5), dhuhr: hm(12, 5), asr: hm(13, 45), maghrib: hm(15, 56), isha: hm(17, 40) },
  iqama: { dhuhr: hm(12, 45) },
  ...over,
});

/** The phone's screen and text size. An iPhone 16 at normal size unless a test says otherwise. */
export function phoneScreen({ fontScale = 1, width = 393, height = 852 } = {}) {
  const size = { width, height, scale: 3, fontScale };
  Dimensions.set({ window: size, screen: size });
}

export async function freshStore() {
  phoneScreen();
  store = await createTestStore();
  return store;
}

export async function renderApp(url = '/') {
  await renderRouter(join(__dirname, '../app'), { initialUrl: url });
  return userEvent.setup();
}

/** The title in the bar of the screen on top. */
export const barTitle = () => screen.container.queryAll((n) => n.type === 'RNSScreenStackHeaderConfig').at(-1)?.props.title as string | undefined;

/** Types the digits of a time on the open pad. */
export async function typeDigits(digits: string) {
  for (const digit of digits) await fireEvent.press(screen.getByRole('keyboardkey', { name: digit }));
}

/** Opens a field, types a time as 12-hour clock text, "12:45 PM", and closes the pad. */
export async function pick(field: RegExp, time: string) {
  const [, h, m, p] = /^(\d+):(\d+) (AM|PM)$/.exec(time) ?? [];
  await fireEvent.press(await screen.findByRole('button', { name: field }));
  await typeDigits(`${h}${m}`);
  await fireEvent.press(screen.getByRole('radio', { name: p }));
  await fireEvent.press(screen.getByRole('button', { name: 'Done' }));
}

export const enterAdhans = async () => {
  await pick(/^Fajr Adhan/, '6:15 AM');
  await pick(/^Sunrise/, '8:05 AM');
  await pick(/^Dhuhr Adhan/, '12:05 PM');
  await pick(/^Asr Adhan/, '1:45 PM');
  await pick(/^Maghrib Adhan/, '3:56 PM');
  await pick(/^Isha Adhan/, '5:40 PM');
};

/** Answers the system dialogs. Returns the spy, and a way to press a button on the latest one. */
export function dialogs() {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  const last = () => alert.mock.calls.at(-1);
  return {
    alert,
    title: () => last()?.[0],
    press: async (label: string) => {
      const button = (last()?.[2] as AlertButton[] | undefined)?.find((b) => b.text === label);
      if (!button) throw new Error(`No dialog button "${label}"`);
      const { act } = jest.requireActual<typeof import('@testing-library/react-native')>('@testing-library/react-native');
      await act(async () => button.onPress?.());
    },
  };
}

/** What the phone reports about itself. Change it before rendering. */
export const phone = { language: 'en', region: 'GB', timeZone: 'Europe/London', uses24h: false };
export const localizationMock = () => {
  const calendars = () => [{ calendar: 'gregory', uses24hourClock: phone.uses24h, firstWeekday: 2, timeZone: phone.timeZone }];
  const locales = () => [{ languageTag: `${phone.language}-${phone.region}`, languageCode: phone.language, regionCode: phone.region }];
  return { getCalendars: calendars, useCalendars: calendars, getLocales: locales, useLocales: locales };
};
