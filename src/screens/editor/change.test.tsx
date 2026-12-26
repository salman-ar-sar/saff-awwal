import { screen, waitFor } from '@testing-library/react-native';

import { appStore, day, details, dialogs, freshStore, NOW, pick, renderApp, TODAY } from '@/screens/testing';

jest.mock('@/data/app', () => ({ openAppStore: async () => jest.requireActual('@/screens/testing').appStore() }));
jest.mock('expo-localization', () => jest.requireActual('@/screens/testing').localizationMock());
jest.mock('expo-location', () => ({ LocationAccuracy: { Balanced: 3 } }));

beforeEach(async () => {
  jest.spyOn(Date, 'now').mockReturnValue(NOW);
  await freshStore();
});
afterEach(async () => {
  jest.restoreAllMocks();
  await appStore().close();
});

const EDIT = 'Edit times for Friday, 25 December 2026';
const save = 'Save for this day';
const start = async () => (await appStore().createMasjid(details())).id;

test('from Home, for one day: a moved Adhan takes its Iqama along, and the saved times stay', async () => {
  const id = await start();
  await appStore().saveDays(id, [day(TODAY)]);
  const user = await renderApp();
  await user.press(await screen.findByRole('button', { name: EDIT }));
  await user.press(await screen.findByRole('button', { name: /^Change this day only/ }));
  await pick(/^Dhuhr Adhan, 12:05 PM/, '12:15 PM');
  expect(await screen.findByText('Dhuhr Iqama moves with it, to 12:55 PM.')).toBeOnTheScreen();
  expect(screen.getByText(/^Dhuhr Adhan: Usually 12:05 PM/)).toBeOnTheScreen();
  await user.press(screen.getByRole('button', { name: save }));
  expect(await screen.findByLabelText(/^Dhuhr Iqama, 12:55 PM, Estimate/)).toBeOnTheScreen();
  expect(await appStore().overridesFor(id, TODAY)).toEqual({ dhuhr: 735 });
  expect((await appStore().getDay(id, TODAY))?.adhan.dhuhr).toBe(725);
});

test('a fixed Iqama stays where it is', async () => {
  const id = await start();
  await appStore().saveDays(id, [day('2026-12-22')]);
  await appStore().setIqamaRule(id, 'dhuhr', { kind: 'fixed', at: 765 });
  const user = await renderApp(`/masjid/${id}/change?date=${TODAY}`);
  await pick(/^Dhuhr Adhan/, '12:15 PM');
  expect(await screen.findByText('Dhuhr Iqama stays at 12:45 PM.')).toBeOnTheScreen();
  await user.press(screen.getByRole('button', { name: save }));
  await waitFor(async () => expect(await appStore().overridesFor(id, TODAY)).toEqual({ dhuhr: 735 }));
  expect(await appStore().getDay(id, TODAY)).toBeNull(); // an estimated day can be changed without being saved
});

test('a change can be cleared, one at a time, back to the usual', async () => {
  const id = await start();
  await appStore().saveDays(id, [day(TODAY)]);
  await appStore().setOverrides(id, TODAY, { asr: 830, ishaIqama: 1180 });
  const user = await renderApp(`/masjid/${id}/change?date=${TODAY}`);
  await user.press(await screen.findByRole('button', { name: 'Use the usual time, Asr Adhan' }));
  expect(await screen.findByRole('button', { name: /^Asr Adhan, 1:45 PM/ })).toBeOnTheScreen();
  await user.press(screen.getByRole('button', { name: save }));
  await waitFor(async () => expect(await appStore().overridesFor(id, TODAY)).toEqual({ ishaIqama: 1180 }));
});

test('the whole day is checked: an Asr after Maghrib is not saved', async () => {
  const id = await start();
  await appStore().saveDays(id, [day(TODAY)]);
  const user = await renderApp(`/masjid/${id}/change?date=${TODAY}`);
  await pick(/^Asr Adhan/, '4:30 PM');
  await user.press(screen.getByRole('button', { name: save }));
  expect(await screen.findByText(/^Fix \d/)).toBeOnTheScreen();
  expect(await appStore().overridesFor(id, TODAY)).toEqual({});
});

test('a warning is shown before it is accepted', async () => {
  const id = await start();
  await appStore().saveDays(id, [day(TODAY)]);
  const user = await renderApp(`/masjid/${id}/change?date=${TODAY}`);
  await pick(/^Dhuhr Iqama/, '1:50 PM'); // after the Asr Adhan
  await user.press(screen.getByRole('button', { name: save }));
  const accept = await screen.findByRole('button', { name: 'Save anyway' });
  expect(await appStore().overridesFor(id, TODAY)).toEqual({});
  await user.press(accept);
  await waitFor(async () => expect(await appStore().overridesFor(id, TODAY)).toEqual({ dhuhrIqama: 830 }));
});

test('leaving with changes asks first', async () => {
  const ask = dialogs();
  const id = await start();
  await appStore().saveDays(id, [day(TODAY)]);
  await renderApp(`/masjid/${id}/change?date=${TODAY}`);
  await pick(/^Asr Iqama/, '2:10 PM');
  const { router } = jest.requireActual<typeof import('expo-router')>('expo-router');
  const { act } = jest.requireActual<typeof import('react')>('react');
  await act(async () => router.back());
  expect(ask.title()).toBe('Leave without saving?');
});
