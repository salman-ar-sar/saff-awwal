import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import type { NativeAlert } from '@/core/types';
import { translator } from '@/i18n/translate';

import { createAlertPort } from './port';
import { screenFor } from './taps';

const mockCreateChannel = jest.fn(async () => {});
jest.mock('expo-modules-core', () => ({
  ...jest.requireActual('expo-modules-core'),
  requireOptionalNativeModule: (name: string) => (name === 'AlertSounds' ? { createChannel: (...a: []) => mockCreateChannel(...a) } : null),
}));
jest.mock('expo-notifications', () => ({
  SchedulableTriggerInputTypes: { DATE: 'date' }, DEFAULT_ACTION_IDENTIFIER: 'default',
  AndroidImportance: { HIGH: 6 }, AndroidAudioUsage: { NOTIFICATION: 5 }, AndroidAudioContentType: { SONIFICATION: 4 },
  setNotificationHandler: jest.fn(),
  setNotificationCategoryAsync: jest.fn(async () => {}), setNotificationChannelAsync: jest.fn(async () => {}),
  scheduleNotificationAsync: jest.fn(async () => {}), cancelScheduledNotificationAsync: jest.fn(async () => {}),
  getAllScheduledNotificationsAsync: jest.fn(), getNotificationChannelsAsync: jest.fn(), deleteNotificationChannelAsync: jest.fn(async () => {}),
  getPermissionsAsync: jest.fn(), getExactAlarmPermissionsAsync: jest.fn(),
}));

const phone = jest.mocked(Notifications);
const alert = (over: Partial<NativeAlert> = {}): NativeAlert => ({
  id: 'm1|2026-12-24|fajr.adhan', fireAt: Date.now() + 60_000, title: 'Fajr', body: 'b', soundKey: 'beep', vibrate: true, hash: 'h', ...over,
});
const own = [{ id: 'x1', title: 'Mine', fileName: 'content://media/1' }];
const port = () => createAlertPort(translator('en'), own);
const on = (os: 'ios' | 'android') => { jest.replaceProperty(Platform, 'OS', os); };

beforeEach(() => jest.clearAllMocks());
afterEach(() => jest.restoreAllMocks());

test('iOS: the sound is on the notification, and there are no channels', async () => {
  on('ios');
  const a = alert();
  await port().put(a);
  await port().put(alert({ soundKey: 'silent' }));
  expect(phone.setNotificationChannelAsync).not.toHaveBeenCalled();
  expect(phone.scheduleNotificationAsync.mock.calls.map(([r]) => r)).toMatchObject([
    { identifier: a.id, content: { sound: 'beep.wav', data: { hash: 'h', fireAt: a.fireAt }, categoryIdentifier: 'saffAlert' }, trigger: { type: 'date', date: a.fireAt } },
    { content: { sound: false } },
  ]);
});

test('Android: one channel per sound and vibration, made once, and alarm-clock delivery', async () => {
  on('android');
  const p = port();
  await p.put(alert());
  await p.put(alert({ id: 'm1|2026-12-24|asr.adhan' }));
  await p.put(alert({ soundKey: 'silent', vibrate: false }));
  await p.put(alert({ soundKey: 'custom:x1' }));
  expect(phone.setNotificationChannelAsync.mock.calls).toMatchObject([
    ['saff.v1.beep.vibrate', { name: 'Soft bell, vibrates', sound: 'beep.wav', enableVibrate: true }],
    ['saff.v1.silent.still', { name: 'Silent', sound: null, enableVibrate: false }],
  ]);
  expect(mockCreateChannel.mock.calls).toEqual([['saff.v1.custom:x1.vibrate', 'Your sound: Mine, vibrates', 'content://media/1', true]]);
  expect(phone.scheduleNotificationAsync.mock.calls[0]![0]).toMatchObject({ content: { sound: true }, trigger: { channelId: 'saff.v1.beep.vibrate', delivery: 'alarmClock' } });
  expect(phone.setNotificationCategoryAsync).toHaveBeenCalledTimes(1);
});

test('an alert already past is refused, not quietly lost', async () => {
  await expect(port().put(alert({ fireAt: Date.now() - 1 }))).rejects.toThrow('already_past');
});

test('"open the app" has no edit button', async () => {
  await port().put(alert({ id: 'm1|openApp' }));
  expect(phone.scheduleNotificationAsync.mock.calls[0]![0].content.categoryIdentifier).toBeUndefined();
});

test('what the phone holds is read back, without the test alert', async () => {
  const held = (identifier: string, data: object) => ({ identifier, content: { title: 't', body: 'b', data }, trigger: null });
  phone.getAllScheduledNotificationsAsync.mockResolvedValue([held('a', { hash: 'h', fireAt: 5 }), held('b', {}), held('saffTest', {})] as never);
  expect(await port().pending()).toEqual([{ id: 'a', hash: 'h' }, { id: 'b', hash: null }]);
});

test('one cancel that fails does not stop the others', async () => {
  phone.cancelScheduledNotificationAsync.mockImplementation(async (id) => { if (id === 'b') throw new Error('no'); });
  expect(await port().cancel(['a', 'b', 'c'])).toEqual({ failed: ['b'] });
  expect(phone.cancelScheduledNotificationAsync).toHaveBeenCalledTimes(3);
});

test('Android 13 says denied before asking; that counts as unasked', async () => {
  on('android');
  phone.getExactAlarmPermissionsAsync.mockResolvedValue({ granted: false } as never);
  phone.getPermissionsAsync.mockResolvedValue({ granted: false, canAskAgain: true, status: 'denied' } as never);
  expect(await port().capability()).toEqual({ permission: 'unasked', exact: false });
  phone.getPermissionsAsync.mockResolvedValue({ granted: false, canAskAgain: false } as never);
  expect(await port().capability()).toMatchObject({ permission: 'denied' });
});

test('tidy forgets old versions and removed sounds, and nothing else', async () => {
  on('android');
  phone.getNotificationChannelsAsync.mockResolvedValue(
    ['saff.v0.beep.vibrate', 'saff.v1.beep.still', 'saff.v1.custom:x1.vibrate', 'saff.v1.custom:gone.still', 'other'].map((id) => ({ id })) as never,
  );
  await port().tidy();
  expect(phone.deleteNotificationChannelAsync.mock.calls.flat()).toEqual(['saff.v0.beep.vibrate', 'saff.v1.custom:gone.still']);
});

test('taps: the button opens the editor on the alert’s date, anything else opens Home', () => {
  expect(screenFor('editTimes', 'm1|2026-12-24|isha.iqama')).toBe('/masjid/m1/timetable?date=2026-12-24');
  expect(screenFor('default', 'm1|2026-12-24|isha.iqama')).toBeNull();
  expect(screenFor('editTimes', 'm1|openApp')).toBeNull();
  expect(screenFor('editTimes', 'saffTest')).toBeNull();
});
