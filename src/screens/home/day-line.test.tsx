import { screen, waitFor, within } from '@testing-library/react-native';
import { act } from 'react';
import { StyleSheet } from 'react-native';

import type { SaveDay } from '@/core/types';
import type { MasjidDetails } from '@/data/contract';

import { appStore, day, details, freshStore, NOW, phoneScreen, renderApp, TODAY, unplaced } from '../testing';

jest.mock('@/data/app', () => ({ openAppStore: async () => jest.requireActual('../testing').appStore() }));
jest.mock('expo-localization', () => jest.requireActual('../testing').localizationMock());
jest.mock('expo-location', () => ({ LocationAccuracy: { Balanced: 3 } }));

beforeEach(async () => {
  jest.spyOn(Date, 'now').mockReturnValue(NOW);
  await freshStore();
});
afterEach(async () => {
  jest.restoreAllMocks();
  await appStore().close();
});

const at = (h: number, m: number) => jest.mocked(Date.now).mockReturnValue(Date.UTC(2026, 11, 25, h, m));
async function open(days: SaveDay[], over: Partial<MasjidDetails> = {}) {
  const { id } = await appStore().createMasjid(details(over));
  await appStore().saveDays(id, days);
  await appStore().updateSettings({ homeView: 'day_line' });
  await renderApp();
}
const lightAt = () => (StyleSheet.flatten(screen.getByTestId('light', { includeHiddenElements: true }).props.style) as { top: number }).top;

test('leads with how long is left, and reads the day in time order', async () => {
  at(13, 53);
  await open([day(TODAY, { iqama: { asr: 845 }, khutbah: 780, estimatedAdhans: ['fajr'] })]);
  expect(await screen.findByRole('header', { name: 'Asr Iqama, 2:05 PM, in 12 minutes' })).toBeOnTheScreen();
  expect(screen.getByText('in 12 minutes')).toBeOnTheScreen();
  const order = ['Fajr Adhan, 6:15 AM, Estimate', 'Sunrise, 8:05 AM', 'Dhuhr Adhan, 12:05 PM', 'Jumu’ah Khutbah, 1:00 PM', 'Asr Adhan, 1:45 PM', 'Maghrib Adhan, 3:56 PM', 'Isha Adhan, 5:40 PM'];
  const read = screen.getAllByLabelText(/^(\S+ Adhan|Sunrise|Jumu’ah Khutbah), \d/).map((node) => node.props.accessibilityLabel as string);
  expect(read.filter((label) => order.includes(label))).toEqual(order);
  expect(screen.getByLabelText('Asr Iqama, 2:05 PM, 20 minutes after Adhan')).toBeOnTheScreen();
  expect(screen.getByLabelText('Dhuhr Iqama, Not set')).toBeOnTheScreen();
  // The word stands beside the name; the line and colour are on the time.
  expect(screen.getAllByText('Estimate', { includeHiddenElements: true }).length).toBeGreaterThan(0);
  // Drawn only.
  expect(screen.queryByTestId('runner')).toBeNull();
});

test('the light moves down once a minute', async () => {
  at(13, 53);
  await open([day(TODAY, { iqama: { asr: 845 } })]);
  await screen.findByText('in 12 minutes');
  const before = lightAt();
  await act(async () => void jest.advanceTimersByTime(5 * 60_000 + 50));
  expect(screen.getByText('in 7 minutes')).toBeOnTheScreen();
  expect(lightAt()).toBeGreaterThan(before);
});

test('an estimated time marks the countdown too', async () => {
  await open([day(TODAY, { estimatedAdhans: ['dhuhr'] })]);
  expect(await screen.findByLabelText('Dhuhr Adhan, 12:05 PM, Estimate, in about 3 hours 5 minutes')).toBeOnTheScreen();
  expect(screen.getByText('in about 3 hours 5 minutes')).toBeOnTheScreen();
});

test('after Isha shows tomorrow’s saved day, or asks for it and works nothing out', async () => {
  at(20, 0);
  await open([day(TODAY)], unplaced);
  expect(await screen.findByText('No times for tomorrow yet')).toBeOnTheScreen();
  expect(screen.queryByText(/^in /)).not.toBeOnTheScreen();
  await act(async () => void (await appStore().saveDays((await appStore().listMasjids())[0]!.id, [day('2026-12-26')])));
  expect(await screen.findByLabelText('Fajr Adhan, Tomorrow, 6:15 AM, in 10 hours 15 minutes')).toBeOnTheScreen();
});

test('with nothing saved for today it asks, as the front row does', async () => {
  await open([day('2026-12-24')], unplaced);
  expect(await screen.findByText('No times for today yet')).toBeOnTheScreen();
  expect(screen.getByRole('button', { name: 'Add today’s times' })).toBeOnTheScreen();
  expect(screen.queryByTestId('runner', { includeHiddenElements: true })).toBeNull();
});

test('at large text Adhan and Iqama stand under the name, with their headings', async () => {
  phoneScreen({ fontScale: 2 });
  await open([day(TODAY, { estimatedAdhans: ['fajr'] })]);
  expect(await screen.findByLabelText('Fajr Adhan, 6:15 AM, Estimate')).toBeOnTheScreen();
  expect(screen.getAllByText('Iqama', { includeHiddenElements: true }).length).toBeGreaterThanOrEqual(5);
});

test('is chosen in Settings, and the front row comes back the same way', async () => {
  const { id } = await appStore().createMasjid(details());
  await appStore().saveDays(id, [day(TODAY)]);
  const user = await renderApp('/settings');
  const group = await screen.findByLabelText('Today screen');
  expect(within(group).getByRole('radio', { name: 'Front row, The next time, large' })).toBeChecked();
  expect(screen.getByTestId('saff-row', { includeHiddenElements: true })).toBeTruthy();

  await user.press(within(group).getByRole('radio', { name: 'Day line, The day, to scale' }));
  await waitFor(() => expect(screen.getByRole('radio', { name: /^Day line/ })).toBeChecked());
  await waitFor(() => expect(screen.getByTestId('runner', { includeHiddenElements: true })).toBeTruthy());
  expect((await appStore().settings()).homeView).toBe('day_line');

  await user.press(screen.getByRole('radio', { name: /^Front row/ }));
  await waitFor(() => expect(screen.getByTestId('saff-row', { includeHiddenElements: true })).toBeTruthy());
});
