import { act, fireEvent, screen } from '@testing-library/react-native';
import { getForegroundPermissionsAsync, requestForegroundPermissionsAsync, watchHeadingAsync } from 'expo-location';
import { router } from 'expo-router';
import { AccessibilityInfo } from 'react-native';

import { declination, qiblaBearing } from '@/core/qibla';

import { appStore, details, freshStore, motion, NOW, renderApp } from '../testing';

jest.mock('@/data/app', () => ({ openAppStore: async () => jest.requireActual('../testing').appStore() }));
jest.mock('expo-localization', () => jest.requireActual('../testing').localizationMock());
jest.mock('expo-location', () => ({
  requestForegroundPermissionsAsync: jest.fn(),
  getForegroundPermissionsAsync: jest.fn(),
  watchHeadingAsync: jest.fn(),
}));

const removed = jest.fn();
beforeEach(async () => {
  jest.spyOn(Date, 'now').mockReturnValue(NOW);
  jest.mocked(getForegroundPermissionsAsync).mockResolvedValue({ granted: true } as never);
  jest.mocked(watchHeadingAsync).mockReset().mockResolvedValue({ remove: removed });
  removed.mockClear();
  await freshStore();
});
afterEach(async () => {
  expect(requestForegroundPermissionsAsync).not.toHaveBeenCalled();
  jest.restoreAllMocks();
  await appStore().close();
});

/** The phone's top this many degrees to the left of the Qibla, as the magnetic compass gives it. */
const point = (left: number, accuracy = 3) => act(async () => {
  const magHeading = (qiblaBearing(51.5, -0.12)! - left - declination(51.5, -0.12, NOW).degrees + 720) % 360;
  jest.mocked(watchHeadingAsync).mock.lastCall![0]({ magHeading, trueHeading: -1, accuracy });
});
const wait = (ms: number) => act(async () => void jest.advanceTimersByTime(ms));

test('turns the user to the Qibla from the masjid, and says once that they face it', async () => {
  const spoken = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
  await appStore().createMasjid(details());
  await renderApp('/qibla');
  expect(await screen.findByText('From Masjid Noor')).toBeOnTheScreen();
  expect(screen.getByText('119°, south-east')).toBeOnTheScreen();
  expect(screen.getByRole('header', { name: 'Finding north' })).toBeOnTheScreen();

  await point(40);
  expect(screen.getByRole('header', { name: 'Turn right 40°' })).toBeOnTheScreen();
  await point(-90);
  expect(screen.getByRole('header', { name: 'Turn left 90°' })).toBeOnTheScreen();
  expect(spoken).not.toHaveBeenCalled();
  await point(2.5);
  expect(screen.getByRole('header', { name: 'You are facing the Qibla' })).toBeOnTheScreen();
  await point(3.6);
  expect(screen.getByRole('header', { name: 'You are facing the Qibla' })).toBeOnTheScreen();
  await point(10);
  expect(screen.getByRole('header', { name: 'Turn right 10°' })).toBeOnTheScreen();
  await point(0);
  expect(spoken).toHaveBeenCalledTimes(1);
  expect(spoken).toHaveBeenCalledWith('You are facing the Qibla');
});

test('a compass that stays inaccurate brings a warning, and no promise of facing', async () => {
  await appStore().createMasjid(details());
  await renderApp('/qibla');
  await screen.findByText('Finding north');
  await point(0, 1);
  await wait(1600);
  expect(screen.getByText('The compass is not accurate just now')).toBeOnTheScreen();
  expect(screen.getByRole('header', { name: 'About here' })).toBeOnTheScreen();
  await point(0, 3);
  expect(screen.queryByText('The compass is not accurate just now')).not.toBeOnTheScreen();
  expect(screen.getByRole('header', { name: 'You are facing the Qibla' })).toBeOnTheScreen();
});

test('stops the compass when another tab is opened', async () => {
  await appStore().createMasjid(details());
  await renderApp('/qibla');
  await screen.findByText('Finding north');
  await point(40);
  await act(async () => router.navigate('/settings'));
  expect(removed).toHaveBeenCalledTimes(1);
});

test('without location permission it reads the motion sensors instead, and does not ask', async () => {
  jest.mocked(getForegroundPermissionsAsync).mockResolvedValue({ granted: false } as never);
  // An iPhone lying flat with its top to magnetic north.
  Object.assign(motion, { qw: 0.7, qz: -0.7, yaw: -Math.PI / 2 });
  await appStore().createMasjid(details());
  await renderApp('/qibla');
  expect(await screen.findByRole('header', { name: 'Turn right 120°' })).toBeOnTheScreen();
  expect(watchHeadingAsync).not.toHaveBeenCalled();
  Object.assign(motion, { qw: 0, qz: 0, yaw: 0 });
});

test.each([
  ['no permission', () => jest.mocked(getForegroundPermissionsAsync).mockResolvedValue({ granted: false } as never)],
  ['an error', () => jest.mocked(watchHeadingAsync).mockRejectedValue(new Error('no compass'))],
  ['silence', () => undefined],
])('with %s and no motion sensor either, the bearing is given and the dial is turned by hand', async (_why, arrange) => {
  arrange();
  await appStore().createMasjid(details());
  await renderApp('/qibla');
  await screen.findByText('From Masjid Noor');
  await wait(2600);
  await wait(2600);
  expect(screen.getByRole('header', { name: '119°, south-east' })).toBeOnTheScreen();
  expect(screen.getByText('The compass cannot be used here')).toBeOnTheScreen();
  const dial = screen.getByLabelText('Compass dial');
  await fireEvent(dial, 'accessibilityAction', { nativeEvent: { actionName: 'decrement' } });
  expect(dial).toHaveAccessibilityValue({ text: 'North is at 350° from the top of the phone' });

  // A finger going a quarter of the way round, clockwise from the top.
  await fireEvent(dial, 'layout', { nativeEvent: { layout: { width: 200, height: 200 } } });
  const touch = (locationX: number, locationY: number) => ({ nativeEvent: { locationX, locationY } });
  await fireEvent(dial, 'responderGrant', touch(100, 0));
  await fireEvent(dial, 'responderMove', touch(170, 30));
  await fireEvent(dial, 'responderMove', touch(200, 100));
  await fireEvent(dial, 'responderRelease', touch(200, 100));
  expect(dial).toHaveAccessibilityValue({ text: 'North is at 80° from the top of the phone' });
});

test('without a location it says why, and opens the masjid to add one', async () => {
  await appStore().createMasjid(details({ latitude: null, longitude: null, locationSource: null }));
  const user = await renderApp('/qibla');
  expect(await screen.findByText('Where is Masjid Noor?')).toBeOnTheScreen();
  expect(watchHeadingAsync).not.toHaveBeenCalled();
  await user.press(screen.getByRole('button', { name: 'Add its location' }));
  expect(await screen.findByLabelText(/^Name/)).toHaveDisplayValue('Masjid Noor');
});

test('at the Kaaba there is no one direction', async () => {
  await appStore().createMasjid(details({ latitude: 21.4225, longitude: 39.8262 }));
  await renderApp('/qibla');
  expect(await screen.findByText(/no single compass direction/)).toBeOnTheScreen();
});

test('before there is a masjid it leads to adding one', async () => {
  const user = await renderApp('/qibla');
  expect(await screen.findByText(/^Add your masjid to see the Qibla/)).toBeOnTheScreen();
  await user.press(screen.getByRole('button', { name: 'Add a masjid first' }));
  expect(await screen.findByLabelText('Name')).toBeOnTheScreen();
});
