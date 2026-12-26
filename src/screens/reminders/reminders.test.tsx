import { screen } from '@testing-library/react-native';
import { getDocumentAsync } from 'expo-document-picker';
import { act } from 'react';
import { Linking } from 'react-native';

import { importSound, removeSound } from '@/alerts/custom-sounds';
import { FakePort } from '@/core/alerts/testing';
import { reminders } from '@/services/reminders-phone';

import { appStore, day, details, dialogs, freshStore, NOW, phone, renderApp, TODAY } from '../testing';

const mockPhone = {
  port: null as unknown as FakePort & { list: () => Promise<unknown[]>; test: jest.Mock; tidy: () => Promise<void> },
  ask: jest.fn(),
  exactSettings: jest.fn(),
};
jest.mock('@/data/app', () => ({ openAppStore: async () => jest.requireActual('../testing').appStore() }));
jest.mock('expo-localization', () => jest.requireActual('../testing').localizationMock());
jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn() }));
jest.mock('expo-file-system', () => ({
  File: class { exists = false; create() {} writeSync() {} delete() {} }, Directory: class {}, Paths: { document: 'd', cache: { list: () => [] } },
}));
jest.mock('@/alerts/taps', () => ({ useAlertTaps: () => undefined }));
jest.mock('@/alerts/custom-sounds', () => ({ importSound: jest.fn(), removeSound: jest.fn(async () => true), checkCustomSounds: async (s: unknown) => s }));
jest.mock('@/alerts/port', () => ({
  ALERT_CAP: 64, createAlertPort: () => mockPhone.port, rearm: async () => undefined,
  askPermission: () => mockPhone.ask(), openExactAlarmSettings: () => mockPhone.exactSettings(),
}));

let id = '';
beforeEach(async () => {
  jest.spyOn(Date, 'now').mockReturnValue(NOW);
  const port = new FakePort();
  mockPhone.port = Object.assign(port, {
    list: async () => [...port.held.values()], test: jest.fn(async () => undefined), tidy: async () => undefined,
  });
  mockPhone.ask.mockReset().mockImplementation(async () => {
    port.permission = 'granted';
    return true;
  });
  jest.mocked(importSound).mockReset();
  jest.mocked(removeSound).mockClear();
  await freshStore();
  id = (await appStore().createMasjid(details())).id;
  await appStore().saveDays(id, [day(TODAY, { khutbah: 13 * 60 })]);
});
afterEach(async () => {
  jest.restoreAllMocks();
  phone.timeZone = 'Europe/London';
  await appStore().close();
});

const pref = async (alert: string) => (await appStore().alertPrefs(id)).find((p) => p.alert === alert)!;
/** waitFor goes by the clock, which stands still here, and cannot wait for the store. */
async function eventually(check: () => unknown) {
  for (let left = 40; ; left--) {
    try {
      return await check();
    } catch (error) {
      if (left === 0) throw error;
      await act(() => new Promise((resolve) => setTimeout(resolve, 25)));
    }
  }
}
const refreshed = () => act(() => reminders.now());
const pick = (name: string) => jest.mocked(getDocumentAsync).mockResolvedValue({ canceled: false, assets: [{ uri: 'file:///cache/x', name, lastModified: 0 }] });

test('opens from Settings with the Adhans on and the Iqamas off, and asks for nothing by itself', async () => {
  mockPhone.port.permission = 'unasked';
  const user = await renderApp('/settings');
  await user.press(await screen.findByRole('button', { name: 'Reminders, Not set up yet' }));
  expect(await screen.findByText('Reminders are not set up yet')).toBeOnTheScreen();
  const on = screen.getAllByRole('switch', { checked: true }).map((s) => s.props.accessibilityLabel);
  expect(on).toEqual(['Fajr Adhan', 'Dhuhr Adhan', 'Asr Adhan', 'Maghrib Adhan', 'Isha Adhan']);
  expect(screen.getByRole('switch', { name: 'Dhuhr Iqama, On Friday, the Khutbah instead', checked: false })).toBeOnTheScreen();
  expect(mockPhone.ask).not.toHaveBeenCalled();
  expect(mockPhone.port.held.size).toBe(0);

  await user.press(screen.getByRole('button', { name: 'Set up reminders' }));
  expect(await screen.findByText('Reminders are on')).toBeOnTheScreen();
  expect(screen.getByText(/^Set until Thursday 31 December/)).toBeOnTheScreen();
  expect(mockPhone.port.held.size).toBeGreaterThan(30);
});

test.each(['unasked', 'denied'] as const)('while the phone has %s, the switches show what was chosen but cannot be used', async (permission) => {
  mockPhone.port.permission = permission;
  await appStore().setAlertPref(id, { ...(await pref('fajr.adhan')), enabled: false });
  const user = await renderApp('/reminders');
  await screen.findByRole('button', { name: permission === 'unasked' ? 'Set up reminders' : 'Open phone settings' });
  for (const one of screen.getAllByRole('switch')) expect(one).toBeDisabled();
  expect(screen.getByRole('switch', { name: 'Fajr Adhan' })).not.toBeChecked();
  expect(screen.getByRole('switch', { name: 'Asr Adhan' })).toBeChecked();
  await user.press(screen.getByRole('switch', { name: 'Asr Iqama' }));
  expect(await pref('asr.iqama')).toMatchObject({ enabled: false });
  expect(mockPhone.ask).not.toHaveBeenCalled();
});

test('setting up is what makes the switches work, and changes none of them', async () => {
  mockPhone.port.permission = 'unasked';
  const before = await appStore().alertPrefs(id);
  const user = await renderApp('/reminders');
  await user.press(await screen.findByRole('button', { name: 'Set up reminders' }));
  expect(await screen.findByText('Reminders are on')).toBeOnTheScreen();
  expect(await appStore().alertPrefs(id)).toEqual(before);
  for (const one of screen.getAllByRole('switch')) expect(one).toBeEnabled();
  await user.press(screen.getByRole('switch', { name: 'Asr Iqama' }));
  await eventually(async () => expect(await pref('asr.iqama')).toMatchObject({ enabled: true, leadMin: 10 }));
});

test('denied leads to the phone’s settings; late alarms and everything off are said too', async () => {
  mockPhone.port.permission = 'denied';
  const open = jest.spyOn(Linking, 'openSettings').mockResolvedValue();
  const user = await renderApp('/reminders');
  await user.press(await screen.findByRole('button', { name: 'Open phone settings' }));
  expect(open).toHaveBeenCalled();

  mockPhone.port.capability = async () => ({ permission: 'granted', exact: false });
  await refreshed();
  await user.press(await screen.findByRole('button', { name: 'Allow exact alarms' }));
  expect(mockPhone.exactSettings).toHaveBeenCalled();

  for (const p of await appStore().alertPrefs(id)) await act(() => appStore().setAlertPref(id, { ...p, enabled: false }));
  expect(await screen.findByText('Reminders are off')).toBeOnTheScreen();
});

test('the Iqama lead moves a minute at a time, stops at 0 and 30, and shows the exact words', async () => {
  await appStore().setAlertPref(id, { ...(await pref('asr.iqama')), enabled: true });
  await appStore().saveDays(id, [day(TODAY, { iqama: { asr: 14 * 60 + 15 }, ifExists: 'replace' })]);
  const user = await renderApp('/reminders');
  await user.press(await screen.findByRole('button', { name: /^Asr Iqama: Time and sound, 10 minutes before, Soft bell/ }));
  expect(await screen.findByText('10 min to Asr Iqama at 2:15 PM')).toBeOnTheScreen();
  await user.press(screen.getByRole('button', { name: 'One minute more' }));
  await user.press(screen.getByRole('button', { name: 'One minute more' }));
  expect(screen.getByText('12 min to Asr Iqama at 2:15 PM')).toBeOnTheScreen();
  await eventually(async () => expect(await pref('asr.iqama')).toMatchObject({ leadMin: 12 }));
  await user.press(screen.getByRole('radio', { name: '30' }));
  expect(screen.getByRole('button', { name: 'One minute more', disabled: true })).toBeOnTheScreen();
  expect(screen.queryByRole('switch', { name: 'Vibrate' })).not.toBeOnTheScreen(); // an iPhone
});

test('on Friday the Dhuhr Iqama reminder is about the Khutbah, and says so', async () => {
  await appStore().setAlertPref(id, { ...(await pref('dhuhr.iqama')), enabled: true });
  const user = await renderApp('/reminders');
  await user.press(await screen.findByRole('button', { name: /^Dhuhr Iqama: / }));
  expect(await screen.findByText('10 min to Jumu’ah Khutbah at 1:00 PM')).toBeOnTheScreen();
  expect(screen.getByText(/^On Friday this becomes/)).toBeOnTheScreen();
});

test('one sound for all; the Adhan cannot be chosen before there is one', async () => {
  const user = await renderApp('/reminders');
  await user.press(await screen.findByRole('button', { name: 'Same sound for all, Soft bell' }));
  expect(await screen.findByText('Not available yet')).toBeOnTheScreen();
  expect(screen.queryByRole('radio', { name: /^Adhan/ })).not.toBeOnTheScreen();
  await user.press(screen.getByRole('radio', { name: 'Silent' }));
  await eventually(async () => expect((await appStore().alertPrefs(id)).every((p) => p.soundKey === 'silent')).toBe(true));
  // A choice for one leaves the rest.
  await user.press(screen.getAllByRole('button', { name: 'Close' })[0]!);
  await user.press(await screen.findByRole('button', { name: /^Fajr Adhan: Adhan sound, Silent/ }));
  await user.press(await screen.findByRole('radio', { name: 'Soft bell' }));
  await user.press(screen.getAllByRole('button', { name: 'Close' })[0]!);
  expect(await screen.findByRole('button', { name: 'Same sound for all, Now different for each' })).toBeOnTheScreen();
});

test('an own sound is added, chosen and deleted; one too long says so', async () => {
  const dialog = dialogs();
  const user = await renderApp('/reminders');
  await user.press(await screen.findByRole('button', { name: /^Asr Adhan: Adhan sound/ }));
  pick('Long.mp3');
  jest.mocked(importSound).mockResolvedValue({ ok: false, problem: 'too_long' });
  await user.press(await screen.findByRole('button', { name: /^Add your own sound/ }));
  expect(await screen.findByText(/^This sound is too long/)).toBeOnTheScreen();

  pick('Birds at dawn.mp3');
  jest.mocked(importSound).mockResolvedValue({ ok: true, fileName: 'saff-1.caf', durationMs: 4000 });
  await user.press(screen.getByRole('button', { name: /^Add your own sound/ }));
  expect(await screen.findByRole('radio', { name: 'Birds at dawn', checked: true })).toBeOnTheScreen();
  expect(screen.queryByText(/^This sound is too long/)).not.toBeOnTheScreen();
  const [sound] = await appStore().listSounds();
  await eventually(async () => expect(await pref('asr.adhan')).toMatchObject({ soundKey: `custom:${sound!.id}` }));
  await user.press(screen.getAllByRole('button', { name: 'Close' })[0]!);

  await user.press(await screen.findByRole('button', { name: 'Delete Birds at dawn' }));
  expect(removeSound).not.toHaveBeenCalled();
  await dialog.press('Delete');
  await eventually(() => expect(removeSound).toHaveBeenCalledWith('saff-1.caf'));
  expect(await pref('asr.adhan')).toMatchObject({ soundKey: 'beep' });
  expect([...mockPhone.port.held.values()].some((a) => a.soundKey.startsWith('custom:'))).toBe(false);
});

test('Taraweeh says when it has no time to go by', async () => {
  await renderApp('/reminders');
  expect(await screen.findByRole('switch', { name: 'Taraweeh, No Taraweeh time is set for this masjid yet' })).toBeOnTheScreen();
  await act(() => appStore().setRamadanPrefs(id, { taraweeh: { kind: 'after_isha', minutes: 15 } }));
  expect(await screen.findByRole('switch', { name: 'Taraweeh' })).toBeOnTheScreen();
});

test('without a masjid it leads to adding one', async () => {
  await appStore().deleteMasjid(id, null);
  await renderApp('/reminders');
  expect(await screen.findByRole('button', { name: 'Add your masjid' })).toBeOnTheScreen();
});

describe('check reminders', () => {
  test('shows what is set and what went wrong, and can set it again and send a test', async () => {
    phone.timeZone = 'Asia/Kolkata';
    await appStore().setAlertPref(id, { ...(await pref('fajr.adhan')), soundKey: 'adhan', vibrate: false });
    mockPhone.port.failWrite = (_, what) => what.endsWith('|2026-12-26|asr.adhan');
    const user = await renderApp('/reminders/check');
    expect(await screen.findByText(/^Some reminders could not be set Friday 25 December, 2:30 PM/)).toBeOnTheScreen();
    expect(screen.getByText('1 change did not work. The app will try again.')).toBeOnTheScreen();
    expect(screen.getByText('The Adhan recording is not available yet, so the soft bell plays.')).toBeOnTheScreen();
    expect(screen.getByText('Technical detail: put_failed')).toBeOnTheScreen();
    expect(screen.getByText('Dhuhr Adhan, 12:05 PM')).toBeOnTheScreen();
    expect(screen.getByText('Friday 25 December, 12:05 PM')).toBeOnTheScreen();
    expect(screen.getByText(/^The phone uses Asia\/Kolkata and the masjid Europe\/London/)).toBeOnTheScreen();
    const count = mockPhone.port.held.size;

    mockPhone.port.failWrite = () => false;
    await user.press(screen.getByRole('button', { name: 'Set reminders again' }));
    expect(await screen.findByText(/^Everything went well/)).toBeOnTheScreen();
    expect(await screen.findByText(String(count + 1))).toBeOnTheScreen();

    await user.press(screen.getByRole('button', { name: 'Send a test in 3 seconds' }));
    expect(await screen.findByText(/^A test is on its way/)).toBeOnTheScreen();
    expect(mockPhone.port.test).toHaveBeenCalledWith('adhanFajr', false);
  });

  test('a test cannot be sent before the phone allows it', async () => {
    mockPhone.port.permission = 'denied';
    const user = await renderApp('/reminders');
    await user.press(await screen.findByRole('button', { name: /^Check reminders/ }));
    expect(await screen.findByRole('button', { name: 'Send a test in 3 seconds', disabled: true })).toBeOnTheScreen();
    expect(screen.getByText('Nothing has been set yet')).toBeOnTheScreen();
    expect(screen.getByText('Not allowed')).toBeOnTheScreen();
  });
});
