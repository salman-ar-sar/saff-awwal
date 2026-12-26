import { fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';
import { act } from 'react';

import { AppRoot } from '@/components/app-root';

import { appStore, details, freshStore, phone, renderApp } from '../testing';
import { DUA_ARABIC } from './dua';
import { RamadanCard } from './ramadan-card';
import { ramadanOf } from './use-ramadan';

jest.mock('@/data/app', () => ({ openAppStore: async () => jest.requireActual('../testing').appStore() }));
jest.mock('expo-localization', () => jest.requireActual('../testing').localizationMock());

let id = '';
beforeEach(async () => {
  await freshStore();
  id = (await appStore().createMasjid(details())).id;
});
afterEach(async () => {
  jest.restoreAllMocks();
  phone.language = 'en';
  await appStore().close();
});

/** London is on UTC until the end of March. Ramadan 1448 is 8 February to 8 March 2027, 29 days. */
const at = (date: string, time = '12:00') => jest.spyOn(Date, 'now').mockReturnValue(Date.parse(`${date}T${time}:00Z`));
const open = async () => {
  const user = await renderApp('/ramadan');
  await screen.findByText('Du’a at Iftar');
  return user;
};
const fasts = () => screen.queryAllByRole('checkbox', { name: /^Fast completed/ });
const todaySwitch = () => screen.queryByRole('switch', { name: 'Fast completed' });
const hijri = (offset: number) => appStore().setHijri(id, { offset, advanceAtMaghrib: true });

test('before Ramadan: the next one, with no countdown and nothing to tick', async () => {
  at('2026-12-25');
  await open();
  expect(await screen.findByText('Ramadan 1448 AH, 2027')).toBeOnTheScreen();
  expect(screen.getByText('Expected to begin on Monday, 8 February 2027.')).toBeOnTheScreen();
  expect(screen.queryByText(/^in /)).not.toBeOnTheScreen();
  expect(screen.queryByText(/days? so far/)).not.toBeOnTheScreen();
  expect(fasts()).toHaveLength(0);
  expect(screen.getByLabelText(/^Day 29 of Ramadan, Monday, 8 March 2027, Suhoor ends, .*Estimate, Iftar/)).toBeOnTheScreen();
  expect(screen.queryByLabelText(/^Day 30 of/)).not.toBeOnTheScreen();
});

test('from Maghrib on the eve: day 1, and tomorrow’s Suhoor', async () => {
  at('2027-02-07', '20:00');
  await open();
  expect(await screen.findByText('Day 1 of Ramadan')).toBeOnTheScreen();
  expect(screen.getByText(/^Tomorrow, Monday/)).toBeOnTheScreen();
  expect(screen.getByLabelText(/^Suhoor ends, .*Tomorrow, in about/)).toBeOnTheScreen();
  expect(todaySwitch()).not.toBeOnTheScreen();
});

test('first day, after midnight and before Fajr: today’s Suhoor is next', async () => {
  at('2027-02-08', '02:00');
  await open();
  expect(await screen.findByText('Day 1 of Ramadan')).toBeOnTheScreen();
  expect(screen.getByLabelText(/^Suhoor ends, .*Estimate, in about \d+ hours?/)).toBeOnTheScreen();
  expect(screen.queryByText(/tomorrow at/)).not.toBeOnTheScreen();
  expect(fasts()).toHaveLength(1);
});

test('the middle: Iftar is next by day, tomorrow’s Suhoor after Maghrib; past days can be ticked, future ones cannot', async () => {
  at('2027-02-19');
  const user = await open();
  expect(await screen.findByText('Day 12 of Ramadan')).toBeOnTheScreen();
  expect(screen.getByLabelText(/^Iftar, .*in about/)).toBeOnTheScreen();
  expect(fasts()).toHaveLength(12);
  expect(screen.getByText('0 of 11 days so far')).toBeOnTheScreen();
  expect(within(screen.getByTestId('ramadan-today')).getByText('Today')).toBeOnTheScreen();

  await user.press(todaySwitch()!);
  expect(await screen.findByText('1 of 12 days so far')).toBeOnTheScreen();
  await user.press(screen.getByRole('checkbox', { name: 'Fast completed, Monday, 8 February 2027' }));
  expect(await screen.findByText('2 of 12 days so far')).toBeOnTheScreen();
  expect(await appStore().getFasts('2027-02-01', '2027-03-31')).toEqual([
    { date: '2027-02-08', completed: true }, { date: '2027-02-19', completed: true },
  ]);
  await user.press(screen.getByRole('checkbox', { name: 'Fast completed, Monday, 8 February 2027', checked: true }));
  expect(await screen.findByText('1 of 12 days so far')).toBeOnTheScreen();

  at('2027-02-19', '20:00');
  await screen.unmount();
  await open();
  expect(await screen.findByLabelText(/^Suhoor ends, .*Tomorrow, in about/)).toBeOnTheScreen();
  expect(screen.getByText('Day 12 of Ramadan')).toBeOnTheScreen();
});

test('after Maghrib on the 29th and last day there is nothing to count down to, preview or not', async () => {
  await appStore().updateSettings({ ramadanPreview: true });
  at('2027-03-08', '20:00');
  await open();
  expect(await screen.findByText('Day 29 of Ramadan')).toBeOnTheScreen();
  expect(screen.queryByText(/^in about/)).not.toBeOnTheScreen();
});

test('the 30th day of a long month', async () => {
  at('2026-03-19');
  await open();
  expect(await screen.findByText('Day 30 of Ramadan')).toBeOnTheScreen();
  expect(await screen.findByText('0 of 29 days so far')).toBeOnTheScreen();
  expect(fasts()).toHaveLength(30);
});

test('the first ten days of Shawwal keep the month just ended, to tick its fasts', async () => {
  at('2027-03-09');
  const user = await open();
  expect(await screen.findByText('Ramadan 1448 AH, 2027')).toBeOnTheScreen();
  await user.press(screen.getByRole('checkbox', { name: 'Fast completed, Monday, 8 March 2027' }));
  expect(await screen.findByText('1 of 29 days so far')).toBeOnTheScreen();
  expect(screen.queryByText(/^Day \d+ of Ramadan$/)).not.toBeOnTheScreen();
  expect(todaySwitch()).not.toBeOnTheScreen();
});

test('after the tenth of Shawwal the next Ramadan is shown', async () => {
  expect(ramadanOf('2027-03-18', 0)!.year).toBe(1448);
  at('2027-03-19');
  await open();
  expect(await screen.findByText('Ramadan 1449 AH, 2028')).toBeOnTheScreen();
  expect(fasts()).toHaveLength(0);
});

test('Taraweeh is shown on the evening it is prayed, from the first night to the one before the last', async () => {
  await appStore().setRamadanPrefs(id, { taraweeh: { kind: 'fixed', minutes: 21 * 60 } });
  at('2027-02-07', '20:00');
  await open();
  expect(screen.getByLabelText('Taraweeh, 9:00 PM, This evening, Sunday 7 February')).toBeOnTheScreen();
  expect(await screen.findByText('Each Taraweeh time is for the evening of that date.')).toBeOnTheScreen();
  expect(screen.getByLabelText('First Taraweeh, evening of Sunday 7 February, 9:00 PM')).toBeOnTheScreen();
  expect(screen.getByLabelText(/^Day 28 of Ramadan, .*Taraweeh, 9:00 PM/)).toBeOnTheScreen();
  expect(screen.getByLabelText(/^Day 29 of Ramadan/).props.accessibilityLabel).not.toMatch(/Taraweeh/);

  await screen.unmount();
  at('2027-03-08');
  await open();
  expect(await screen.findByText('Day 29 of Ramadan')).toBeOnTheScreen();
  expect(screen.queryByLabelText(/^Taraweeh/)).not.toBeOnTheScreen();
});

test.each([[1, '2027-02-07'], [3, '2027-02-05'], [-3, '2027-02-11']])('a Hijri offset of %i moves the start', (offset, first) => {
  expect(ramadanOf('2026-12-25', offset)!.dates[0]).toBe(first);
});

test('the offset moves the day number and the schedule', async () => {
  await hijri(1);
  at('2027-02-08');
  await open();
  expect(await screen.findByText('Day 2 of Ramadan')).toBeOnTheScreen();
  expect(screen.getByLabelText(/^Day 1 of Ramadan, Sunday, 7 February 2027/)).toBeOnTheScreen();
});

test('outside the Hijri table the Ramadan parts are hidden', () => {
  expect(ramadanOf('2090-01-01', 0)).toBeNull();
});

test('the du’a is exactly as published, with its source', async () => {
  expect(DUA_ARABIC).toBe('\u0630\u064e\u0647\u064e\u0628\u064e \u0627\u0644\u0638\u0651\u064e\u0645\u064e\u0623\u064f \u0648\u064e\u0627\u0628\u0652\u062a\u064e\u0644\u0651\u064e\u062a\u0650 \u0627\u0644\u0652\u0639\u064f\u0631\u064f\u0648\u0642\u064f \u0648\u064e\u062b\u064e\u0628\u064e\u062a\u064e \u0627\u0644\u0623\u064e\u062c\u0652\u0631\u064f \u0625\u0650\u0646\u0652 \u0634\u064e\u0627\u0621\u064e \u0627\u0644\u0644\u0651\u064e\u0647\u064f');
  at('2027-02-08');
  await open();
  expect(screen.getByText(DUA_ARABIC)).toBeOnTheScreen();
  expect(screen.getByText(/^The thirst has gone/)).toBeOnTheScreen();
  expect(screen.getByText('Sunan Abi Dawud 2357')).toBeOnTheScreen();
});

test('in Arabic, the du’a has its source and no translation', async () => {
  phone.language = 'ar';
  at('2027-02-08');
  await renderApp('/ramadan');
  expect(await screen.findByText(DUA_ARABIC)).toBeOnTheScreen();
  expect(screen.getByText('سنن أبي داود 2357')).toBeOnTheScreen();
  expect(screen.queryByText(/thirst/)).not.toBeOnTheScreen();
  expect(await screen.findByText('اليوم 1 من رمضان')).toBeOnTheScreen();
});

test('no location and nothing saved: a calm message and no times', async () => {
  await appStore().updateMasjid(id, { latitude: null, longitude: null, locationSource: null });
  at('2026-12-25');
  await open();
  expect(screen.getByText('No times to show yet')).toBeOnTheScreen();
  expect(screen.queryByText(/^Ramadan 1448 AH/)).not.toBeOnTheScreen();
});

test('without a location in Ramadan the fasts can still be kept, and each dash has its reason', async () => {
  await appStore().updateMasjid(id, { latitude: null, longitude: null, locationSource: null });
  at('2027-02-09');
  await open();
  expect(screen.getByText('No times to show yet')).toBeOnTheScreen();
  expect(await screen.findByText(/^No Fajr time is saved/)).toBeOnTheScreen();
  expect(fasts()).toHaveLength(2);
});

test('settings are checked, saved and shown', async () => {
  at('2027-02-08');
  const user = await renderApp('/settings');
  await user.press(await screen.findByRole('button', { name: /^Ramadan, / }));
  await user.press(await screen.findByRole('button', { name: 'Ramadan settings' }));
  await fireEvent.changeText(await screen.findByLabelText('Minutes before Fajr'), '90');
  await user.press(screen.getByRole('radio', { name: 'At a fixed time' }));
  await user.press(screen.getByRole('button', { name: 'Save' }));
  expect(screen.getByText('Enter whole minutes from 0 to 60.')).toBeOnTheScreen();
  expect(screen.getByText('Enter a time, such as 9:30.')).toBeOnTheScreen();

  await fireEvent.changeText(screen.getByLabelText(/^Minutes before Fajr/), '١٠');
  await fireEvent.changeText(screen.getByLabelText(/^Taraweeh time/), '9:30');
  expect(screen.getByRole('radio', { name: 'PM', checked: true })).toBeOnTheScreen();
  await user.press(screen.getByRole('radio', { name: '20 rak’ahs' }));
  await fireEvent.changeText(screen.getByLabelText(/^Notes/), 'Upstairs hall');
  await user.press(screen.getByRole('switch', { name: /^Show outside Ramadan/ }));
  await user.press(screen.getByRole('button', { name: 'Save' }));
  await waitFor(async () => expect(await appStore().ramadanPrefs(id)).toEqual({
    suhoorBeforeFajr: 10, taraweeh: { kind: 'fixed', minutes: 21 * 60 + 30 }, rakats: 20, notes: 'Upstairs hall',
  }));
  expect((await appStore().settings()).ramadanPreview).toBe(true);
  expect(await screen.findByLabelText(/^Taraweeh, 9:30 PM.*20 rak’ahs, Upstairs hall/)).toBeOnTheScreen();
});

test.each([
  ['outside Ramadan', '2026-12-25', false, false],
  ['with the preview on', '2026-12-25', true, true],
  ['in Ramadan', '2027-02-08', false, true],
])('the card %s', async (_, date, ramadanPreview, shown) => {
  at(date);
  await appStore().updateSettings({ ramadanPreview });
  const [masjid] = await appStore().listMasjids();
  await renderRouter({
    index: () => <AppRoot open={async () => appStore()}><RamadanCard masjid={masjid!} /></AppRoot>,
  });
  const card = () => screen.queryByRole('button', { name: /Suhoor ends, .*Iftar, / });
  if (shown) await waitFor(() => expect(card()).toBeOnTheScreen());
  else {
    await act(() => jest.advanceTimersByTimeAsync(500));
    expect(card()).not.toBeOnTheScreen();
  }
});
