import { screen } from '@testing-library/react-native';

import { appStore, details, freshStore, NOW, phone, renderApp } from './testing';

jest.mock('@/data/app', () => ({ openAppStore: async () => jest.requireActual('./testing').appStore() }));
jest.mock('expo-localization', () => jest.requireActual('./testing').localizationMock());

let id: string;
beforeEach(async () => {
  jest.spyOn(Date, 'now').mockReturnValue(NOW);
  id = (await (await freshStore()).createMasjid(details({ timezone: 'Asia/Kolkata', latitude: 11.26, longitude: 75.78 }))).id;
});
afterEach(async () => {
  jest.restoreAllMocks();
  Object.assign(phone, { region: 'GB', timeZone: 'Europe/London' });
  await appStore().close();
});

test('home: the old name of the same zone is not another timezone', async () => {
  phone.timeZone = 'Asia/Calcutta';
  await renderApp();
  await screen.findByText('Friday 25 December');
  expect(screen.queryByText(/^Times are in the masjid’s timezone/)).not.toBeOnTheScreen();
});

test('home: a different zone is still pointed out', async () => {
  phone.timeZone = 'Asia/Karachi';
  await renderApp();
  expect(await screen.findByText('Times are in the masjid’s timezone, Asia/Kolkata.')).toBeOnTheScreen();
});

test('calculated times: the phone’s region is used for a masjid in the same zone', async () => {
  Object.assign(phone, { region: 'IN', timeZone: 'Asia/Calcutta' });
  await renderApp(`/masjid/${id}/calculate`);
  expect(await screen.findByText('Common in this phone’s region')).toBeOnTheScreen();
});
