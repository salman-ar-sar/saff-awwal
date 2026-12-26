import { fireEvent, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import { act } from 'react';

import { appStore, day, details, dialogs, freshStore, NOW, renderApp } from '../testing';

jest.mock('@/data/app', () => ({ openAppStore: async () => jest.requireActual('../testing').appStore() }));
jest.mock('expo-localization', () => jest.requireActual('../testing').localizationMock());

let id = '';
beforeEach(async () => {
  jest.spyOn(Date, 'now').mockReturnValue(NOW);
  await freshStore();
  id = (await appStore().createMasjid(details())).id;
});
afterEach(async () => {
  jest.restoreAllMocks();
  await appStore().close();
});
const choices = () => appStore().calcChoices(id);
const url = () => `/masjid/${id}/estimates`;

test('opens from Settings, with everything automatic', async () => {
  const user = await renderApp('/settings');
  await user.press(await screen.findByRole('button', { name: 'Adhan estimates, Automatic' }));
  expect(await screen.findByText(/Times you saved are never changed/)).toBeOnTheScreen();
  expect(await screen.findByRole('button', { name: 'Calculation method, Automatic. Now using: Muslim World League' })).toBeOnTheScreen();
  expect(screen.getAllByRole('radio', { name: /^Automatic, Now using/, checked: true })).toHaveLength(2);
  expect(screen.queryByText('Isha in Ramadan')).not.toBeOnTheScreen();
});

test('opens from a masjid’s own menu', async () => {
  const user = await renderApp('/masjids');
  await user.press(await screen.findByRole('button', { name: 'More for Masjid Noor' }));
  await user.press(await screen.findByRole('button', { name: 'Adhan estimates' }));
  expect(await screen.findByText(/Times you saved are never changed/)).toBeOnTheScreen();
});

test('choices are saved at once, can go back to automatic, and never touch saved times', async () => {
  await appStore().saveDays(id, [day('2026-12-24')]);
  const before = await appStore().history(id);
  const user = await renderApp(url());
  await user.press(await screen.findByRole('button', { name: /^Calculation method/ }));
  expect(screen.queryByRole('radio', { name: 'Custom angles' })).not.toBeOnTheScreen();
  await user.press(await screen.findByRole('radio', { name: 'Umm al-Qura, Makkah' }));
  expect(await screen.findByRole('radio', { name: 'Automatic, Only for masjids in Saudi Arabia', checked: true })).toBeOnTheScreen();
  await user.press(screen.getByRole('radio', { name: '30 minutes later' }));
  await user.press(screen.getByRole('radio', { name: /^Hanafi/ }));
  await user.press(screen.getByRole('radio', { name: /^One seventh of the night/ }));
  expect(await screen.findByRole('radio', { name: /^One seventh/, checked: true })).toBeOnTheScreen();
  expect(await choices()).toEqual({ method: 'umm_al_qura', ramadanIsha: true, asr: 'hanafi', highLatitude: 'seventh_of_night' });

  await user.press(screen.getByRole('button', { name: /^Calculation method/ }));
  // The sheet's is the first; the page behind it has its own.
  await user.press((await screen.findAllByRole('radio', { name: /^Automatic, The app chooses/ }))[0]!);
  expect(await screen.findByRole('button', { name: /^Calculation method, Automatic/ })).toBeOnTheScreen();
  expect(await choices()).not.toHaveProperty('method');
  expect(await appStore().history(id)).toEqual(before);
});

test('angles are checked, saved together and cleared again', async () => {
  const user = await renderApp(url());
  await user.press(await screen.findByRole('button', { name: /^Advanced/ }));
  await fireEvent.changeText(screen.getByLabelText('Fajr angle in degrees'), '45');
  await user.press(screen.getByRole('radio', { name: 'Minutes' }));
  await user.press(screen.getByRole('button', { name: 'Save angles' }));
  expect(screen.getByText('Enter an angle from 1 to 30.')).toBeOnTheScreen();
  expect(screen.getByText('Enter whole minutes from 1 to 300.')).toBeOnTheScreen();
  expect(await choices()).toEqual({});

  await fireEvent.changeText(screen.getByLabelText(/^Fajr angle/), '١٨٫٥');
  await fireEvent.changeText(screen.getByLabelText(/^Minutes after Maghrib/), '90');
  await user.press(screen.getByRole('button', { name: 'Save angles' }));
  expect(await screen.findByDisplayValue('18.5')).toBeOnTheScreen();
  expect(await choices()).toEqual({ fajrAngle: 18.5, isha: { mode: 'interval', minutes: 90 } });

  await fireEvent.changeText(screen.getByLabelText('Fajr angle in degrees'), '');
  await user.press(screen.getByRole('radio', { name: 'Automatic' }));
  await user.press(screen.getByRole('button', { name: 'Save angles' }));
  await screen.findByRole('button', { name: /^Advanced/, expanded: false });
  expect(await choices()).toEqual({});
});

test('leaving with angles not saved asks first', async () => {
  const dialog = dialogs();
  const user = await renderApp('/settings');
  await user.press(await screen.findByRole('button', { name: /^Adhan estimates/ }));
  await user.press(await screen.findByRole('button', { name: /^Advanced/ }));
  await fireEvent.changeText(screen.getByLabelText('Fajr angle in degrees'), '18');
  await act(async () => router.back());
  expect(dialog.title()).toBe('Leave without saving?');
  await dialog.press('Leave without saving');
  expect(await screen.findByText('Appearance')).toBeOnTheScreen();
});

test.each([['/settings', null], ['/masjids', 'More for Masjid Noor']])('the Hijri date has a page of its own, opened from %s', async (from, menu) => {
  const user = await renderApp(from);
  if (menu) await user.press(await screen.findByRole('button', { name: menu }));
  await user.press(await screen.findByRole('button', { name: /^Hijri date/ }));
  expect(await screen.findByText('If the date at Masjid Noor is different, choose the one it uses today.')).toBeOnTheScreen();
});

test('each Hijri choice shows the date it gives today', async () => {
  const user = await renderApp(`/masjid/${id}/hijri`);
  expect(await screen.findByRole('radio', { name: 'As calculated, 16 Rajab 1448 AH', checked: true })).toBeOnTheScreen();
  await user.press(screen.getByRole('radio', { name: '2 days behind, 14 Rajab 1448 AH' }));
  expect(await screen.findByRole('radio', { name: /^2 days behind/, checked: true })).toBeOnTheScreen();
  await user.press(screen.getByRole('switch', { name: /^Hijri day starts at Maghrib/, checked: true }));
  expect(await screen.findByRole('switch', { checked: false })).toBeOnTheScreen();
  expect(await appStore().getMasjid(id)).toMatchObject({ hijriOffset: -2, hijriAdvanceAtMaghrib: false });
});

test('without a location it says why there is nothing to set', async () => {
  await appStore().updateMasjid(id, { latitude: null, longitude: null, locationSource: null });
  await renderApp(url());
  expect(await screen.findByText('Estimates need a location')).toBeOnTheScreen();
  expect(screen.getByRole('button', { name: 'Add its location' })).toBeOnTheScreen();
  expect(screen.queryByText('Asr time')).not.toBeOnTheScreen();
  expect(screen.queryByRole('radio')).not.toBeOnTheScreen();
});

test('a method that is followed takes the place of the choices, until the user stops', async () => {
  await appStore().follow(id, { method: 'karachi', asr: 'hanafi', minutes: { fajr: 1, sunrise: 0, dhuhr: 0, asr: 0, maghrib: 0, isha: 0 } }, { rules: {}, days: {} });
  const ask = dialogs();
  const user = await renderApp(url());
  expect(await screen.findByText('Masjid Noor follows University of Islamic Sciences, Karachi')).toBeOnTheScreen();
  expect(screen.getByText('With the Hanafi Asr')).toBeOnTheScreen();
  expect(screen.queryByRole('button', { name: /^Calculation method/ })).not.toBeOnTheScreen();
  expect(screen.getByText('Short nights')).toBeOnTheScreen();
  await user.press(screen.getByRole('button', { name: 'Stop following' }));
  await ask.press('Stop following');
  expect(await screen.findByRole('button', { name: /^Calculation method/ })).toBeOnTheScreen();
  expect((await appStore().facts(id)).follows).toBeNull();
});
