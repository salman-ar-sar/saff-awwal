import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { Platform } from 'react-native';

import { widgetPort } from '@/services/widget';

import { appStore, day, details, freshStore, NOW, renderApp, TODAY, typeDigits } from './testing';

// The same screens with Android's own furniture. The native parts themselves are only seen on a device.
jest.mock('react-native/Libraries/Utilities/Platform', () => {
  const actual = jest.requireActual('react-native/Libraries/Utilities/Platform');
  const real = actual.default ?? actual;
  const android = Object.create(real, {
    OS: { value: 'android' }, Version: { value: 36 }, isTV: { value: false },
    select: { value: (spec: Record<string, unknown>) => ('android' in spec ? spec.android : 'native' in spec ? spec.native : spec.default) },
  });
  return { __esModule: true, default: android };
});
jest.mock('@/data/app', () => ({ openAppStore: async () => jest.requireActual('./testing').appStore() }));
jest.mock('expo-localization', () => jest.requireActual('./testing').localizationMock());
jest.mock('expo-location', () => ({ LocationAccuracy: { Balanced: 3 } }));

let id = '';
beforeEach(async () => {
  jest.spyOn(Date, 'now').mockReturnValue(NOW);
  await freshStore();
  id = (await appStore().createMasjid(details())).id;
  await appStore().saveDays(id, [day(TODAY, { estimatedAdhans: ['fajr'], khutbah: 780 })]);
});
afterEach(async () => {
  jest.restoreAllMocks();
  await appStore().close();
});

test('the tests below really are Android', () => expect(Platform.OS).toBe('android'));

test('Home, in both views', async () => {
  await renderApp('/settings'); // Home is drawn in the tab beside it
  await screen.findByRole('radio', { name: /^Day line/ });
  expect(screen.getByLabelText('Dhuhr Adhan, 12:05 PM, in 3 hours 5 minutes')).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole('radio', { name: /^Day line/ }));
  await waitFor(() => expect(screen.getByTestId('runner', { includeHiddenElements: true })).toBeTruthy());
  expect(screen.getByLabelText('Dhuhr Adhan, 12:05 PM, in 3 hours 5 minutes')).toBeOnTheScreen();
});

test('choices are joined buttons that still work as one radio group', async () => {
  await renderApp('/settings');
  await fireEvent.press(await screen.findByRole('radio', { name: 'Dark' }));
  await waitFor(() => expect(screen.getByRole('radio', { name: 'Dark' })).toBeChecked());
  expect((await appStore().settings()).theme).toBe('dark');
});

test('Dates has one button for adding times, with the three ways behind it', async () => {
  await renderApp('/dates');
  await fireEvent.press(await screen.findByRole('button', { name: 'Add times' }));
  expect(await screen.findByRole('button', { name: /^Scan the board/ })).toBeOnTheScreen();
  expect(screen.getByRole('button', { name: /^Whole month/ })).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole('button', { name: /^Type one day/ }));
  expect(await screen.findByRole('button', { name: 'Date, Saturday, 26 December 2026' })).toBeOnTheScreen();
});

test('the number pad types a time', async () => {
  await renderApp(`/masjid/${id}/timetable?date=${TODAY}`);
  await fireEvent.press(await screen.findByRole('button', { name: /^Asr Iqama/ }));
  await typeDigits('205');
  await fireEvent.press(screen.getByRole('button', { name: 'Done' }));
  expect(screen.getByRole('button', { name: /^Asr Iqama, 2:05 PM/ })).toBeOnTheScreen();
});

test('masjids and the masjid form open', async () => {
  await renderApp('/masjids');
  expect(await screen.findByText('London, United Kingdom. Showing on Today')).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole('button', { name: 'Add a masjid' }));
  expect(await screen.findByRole('button', { name: 'Place, Search for a town or city' })).toBeOnTheScreen();
});

test('Settings offers each widget, and says how to add one by hand where the phone will not', async () => {
  jest.spyOn(widgetPort, 'canPin').mockResolvedValue(true);
  const pin = jest.spyOn(widgetPort, 'pin').mockResolvedValue();
  await renderApp('/settings');
  await fireEvent.press(await screen.findByRole('button', { name: /^Add a widget/ }));
  await fireEvent.press(await screen.findByRole('button', { name: /^Whole day, wide/ }));
  expect(pin).toHaveBeenCalledWith('day');
  await waitFor(() => expect(screen.queryByRole('button', { name: /^Whole day, wide/ })).toBeNull());

  pin.mockRejectedValue(new Error('no'));
  await fireEvent.press(screen.getByRole('button', { name: /^Add a widget/ }));
  await fireEvent.press(await screen.findByRole('button', { name: /^Next prayer, slim/ }));
  expect(await screen.findByText(/touch and hold one of its widgets/)).toBeOnTheScreen();
});
