import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { requestForegroundPermissionsAsync, getCurrentPositionAsync } from 'expo-location';
import { router } from 'expo-router';
import { act } from 'react';

import { appStore, day, details, dialogs, freshStore, NOW, phone, pick, renderApp, TODAY, typeDigits, unplaced } from './testing';

jest.mock('@/data/app', () => ({ openAppStore: async () => jest.requireActual('./testing').appStore() }));
jest.mock('expo-localization', () => jest.requireActual('./testing').localizationMock());
jest.mock('expo-location', () => ({
  LocationAccuracy: { Balanced: 3 },
  requestForegroundPermissionsAsync: jest.fn(),
  getCurrentPositionAsync: jest.fn(),
}));

beforeEach(async () => {
  jest.spyOn(Date, 'now').mockReturnValue(NOW);
  await freshStore();
});
afterEach(async () => {
  jest.restoreAllMocks();
  Object.assign(phone, { uses24h: false, timeZone: 'Europe/London' });
  await appStore().close();
});

const title = (name: string) => screen.findByText(name);

describe('welcome and adding a masjid', () => {
  test('welcome leads to the form, then first times; location is asked for only on tap', async () => {
    jest.mocked(requestForegroundPermissionsAsync).mockResolvedValue({ granted: false } as never);
    const user = await renderApp();
    expect(await title('Your masjid’s own prayer times')).toBeOnTheScreen();
    expect(screen.getByText('Saff Awwal')).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Add your masjid' }));
    await screen.findByLabelText('Name');
    expect(requestForegroundPermissionsAsync).not.toHaveBeenCalled();

    // Nothing typed: every required field says so, and nothing is created.
    await user.press(screen.getByRole('button', { name: 'Save and continue' }));
    expect(await screen.findByText('Fix 2 things before saving')).toBeOnTheScreen();
    expect(await appStore().listMasjids()).toEqual([]);

    await user.press(screen.getByRole('button', { name: 'Use my current location' }));
    expect(await screen.findByText(/^Location access is off/)).toBeOnTheScreen();
    expect(getCurrentPositionAsync).not.toHaveBeenCalled();

    await fireEvent.changeText(screen.getByLabelText(/^Name/), 'Masjid Noor');
    await user.press(screen.getByRole('button', { name: 'More details' }));
    await fireEvent.changeText(screen.getByLabelText(/^Latitude/), '٥١٫٥');
    await fireEvent.changeText(screen.getByLabelText(/^Longitude/), '−0.12');
    await user.press(screen.getByRole('button', { name: 'This phone’s timezone: Europe/London' }));
    await user.press(screen.getByRole('button', { name: 'Save and continue' }));

    expect(await title('How would you like to start for Masjid Noor?')).toBeOnTheScreen();
    expect(await appStore().listMasjids()).toMatchObject([
      { name: 'Masjid Noor', nameAr: null, latitude: 51.5, longitude: -0.12, timezone: 'Europe/London', locationSource: 'manual' },
    ]);
    // Scanning leads, as the quickest way to start.
    expect(screen.getByRole('button', { name: /^Scan a board, Recommended/ })).toBeOnTheScreen();
  });

  test('a location reading fills the coordinates; a failed one explains what to do', async () => {
    jest.mocked(requestForegroundPermissionsAsync).mockResolvedValue({ granted: true } as never);
    jest.mocked(getCurrentPositionAsync).mockRejectedValueOnce(new Error('no fix'));
    const user = await renderApp('/masjid/new');
    await user.press(await screen.findByRole('button', { name: 'Use my current location' }));
    expect(await screen.findByText(/^Your location could not be found just now/)).toBeOnTheScreen();
    jest.mocked(getCurrentPositionAsync).mockResolvedValueOnce({ coords: { latitude: 13.0826802, longitude: 80.2707184 } } as never);
    await user.press(screen.getByRole('button', { name: 'Use my current location' }));
    expect(await screen.findByText('Location filled in from this phone.')).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'More details' }));
    expect(screen.getByLabelText(/^Latitude/)).toHaveDisplayValue('13.08268');
    expect(screen.getByLabelText(/^Longitude/)).toHaveDisplayValue('80.27072');
  });

  test('the timezone list can be searched', async () => {
    const user = await renderApp('/masjid/new');
    await user.press(await screen.findByRole('button', { name: 'Timezone, Choose a timezone' }));
    await fireEvent.changeText(await screen.findByLabelText('Search by city or region'), 'new york');
    await user.press(await screen.findByRole('button', { name: 'New York, America' }));
    expect(await screen.findByRole('button', { name: 'Timezone, America/New York' })).toBeOnTheScreen();
  });

  test('calculated times need the user to choose both the method and the Asr rule', async () => {
    const { id } = await appStore().createMasjid(details());
    const user = await renderApp(`/masjid/${id}/calculate`);
    await user.press(await screen.findByRole('button', { name: 'Fill in the times' }));
    expect(screen.getByText('Choose a calculation method.')).toBeOnTheScreen();
    expect(screen.getByText('Choose an Asr time.')).toBeOnTheScreen();
    expect(screen.queryAllByRole('radio', { checked: true })).toHaveLength(0);
    await user.press(screen.getByRole('radio', { name: 'Muslim World League' }));
    await user.press(screen.getByRole('radio', { name: /^Hanafi/ }));
    await user.press(screen.getByRole('button', { name: 'Fill in the times' }));
    expect(await screen.findByRole('button', { name: /^Asr Adhan, .*Estimate/ })).toBeOnTheScreen();
  });
});

describe('home', () => {
  test('says plainly when today has no times', async () => {
    const { id } = await appStore().createMasjid(details(unplaced));
    await appStore().saveDays(id, [day('2026-12-24')]);
    const user = await renderApp();
    expect(await title('No times for today yet')).toBeOnTheScreen();
    expect(screen.queryByText('6:15')).not.toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Add today’s times' }));
    expect(await screen.findByRole('button', { name: 'Fajr Adhan, Not set' })).toBeOnTheScreen();
  });

  test('leads with the next time, and shows today’s saved times with estimates marked and Friday’s Khutbah', async () => {
    const { id } = await appStore().createMasjid(details());
    await appStore().saveDays(id, [day(TODAY, { estimatedAdhans: ['fajr'], khutbah: 780 })]);
    await renderApp();
    expect(await screen.findByLabelText('Dhuhr Adhan, 12:05 PM, in 3 hours 5 minutes')).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: /^Dhuhr Adhan/ })).toBeOnTheScreen();
    expect(screen.getByLabelText('Dhuhr Iqama, 12:45 PM, 40 minutes after Adhan')).toBeOnTheScreen();
    expect(screen.getByLabelText('Fajr Adhan, 6:15 AM, Estimate')).toBeOnTheScreen();
    expect(screen.getByLabelText('Asr Iqama, Not set')).toBeOnTheScreen();
    expect(screen.getByLabelText('Jumu’ah Khutbah, 1:00 PM')).toBeOnTheScreen();
    expect(screen.queryByText(/masjid’s timezone/)).not.toBeOnTheScreen();
    // As a board writes them. Screen readers get the AM and PM above.
    expect(screen.getAllByText('12:05')).toHaveLength(2);
    expect(screen.queryByText(/AM|PM/)).not.toBeOnTheScreen();
  });

  test('counts down by the minute and moves on by itself', async () => {
    const { id } = await appStore().createMasjid(details());
    await appStore().saveDays(id, [day(TODAY, { iqama: { asr: 845 } })]);
    jest.mocked(Date.now).mockReturnValue(Date.UTC(2026, 11, 25, 13, 53));
    const wait = (minutes: number) => act(async () => void jest.advanceTimersByTime(minutes * 60_000 + 50));
    await renderApp();
    expect(await screen.findByLabelText('Asr Iqama, 2:05 PM, in 12 minutes')).toBeOnTheScreen();
    expect(screen.getByText('in 12 minutes')).toBeOnTheScreen();
    await wait(11);
    expect(screen.getByText('in 1 minute')).toBeOnTheScreen();
    await wait(1);
    expect(screen.getByLabelText('Maghrib Adhan, 3:56 PM, in 1 hour 51 minutes')).toBeOnTheScreen();
  });

  test('an estimated next time looks and sounds estimated', async () => {
    const { id } = await appStore().createMasjid(details());
    await appStore().saveDays(id, [day(TODAY, { estimatedAdhans: ['dhuhr'] })]);
    await renderApp();
    expect(await screen.findByLabelText('Dhuhr Adhan, 12:05 PM, Estimate, in about 3 hours 5 minutes')).toBeOnTheScreen();
    expect(screen.getAllByText('Estimate')).toHaveLength(2); // beside the headline and in the table
  });

  test('says when every Adhan is the app’s own', async () => {
    const { id } = await appStore().createMasjid(details());
    await appStore().saveDays(id, [day(TODAY, { source: 'estimate_confirmed', estimatedAdhans: ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'] })]);
    await renderApp();
    expect(await screen.findByRole('button', { name: 'Calculated, not from your masjid' })).toBeOnTheScreen();
    expect(screen.queryByText(/confirmed/i)).not.toBeOnTheScreen();
  });

  test('after the last time of the day it leads with tomorrow’s saved Fajr', async () => {
    const { id } = await appStore().createMasjid(details());
    await appStore().saveDays(id, [day(TODAY), day('2026-12-26')]);
    jest.mocked(Date.now).mockReturnValue(Date.UTC(2026, 11, 25, 20));
    await renderApp();
    expect(await screen.findByLabelText('Fajr Adhan, Tomorrow, 6:15 AM, in 10 hours 15 minutes')).toBeOnTheScreen();
    expect(screen.getByText('Saturday 26 December')).toBeOnTheScreen();
  });

  test('without it, asks for tomorrow’s times and works nothing out', async () => {
    const { id } = await appStore().createMasjid(details(unplaced));
    await appStore().saveDays(id, [day(TODAY)]);
    jest.mocked(Date.now).mockReturnValue(Date.UTC(2026, 11, 25, 20));
    const user = await renderApp();
    expect(await title('No times for tomorrow yet')).toBeOnTheScreen();
    expect(screen.queryByText(/^in /)).not.toBeOnTheScreen();
    expect(screen.getByLabelText(/^Fajr Adhan, 6:15 AM/)).toBeOnTheScreen(); // today's, still there to read
    await user.press(screen.getByRole('button', { name: 'Add tomorrow’s times' }));
    expect(await screen.findByRole('button', { name: 'Date, Saturday, 26 December 2026' })).toBeOnTheScreen();
  });

  test('offers the nearest saved date to start from, and saves nothing by itself', async () => {
    const { id } = await appStore().createMasjid(details(unplaced));
    await appStore().saveDays(id, [day('2026-12-18')]);
    const user = await renderApp();
    await user.press(await screen.findByRole('button', { name: 'Copy from Friday, 18 December 2026' }));
    expect(await screen.findByText('Times copied from Friday, 18 December 2026. Nothing is saved yet.')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Date, Friday, 25 December 2026' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: /^Fajr Adhan, 6:15 AM/ })).toBeOnTheScreen();
    expect(await appStore().getDay(id, TODAY)).toBeNull();
    await user.press(screen.getByRole('button', { name: 'Save times' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Save times' })).not.toBeOnTheScreen());
    expect((await appStore().getDay(id, TODAY))?.source).toBe('copy');
  });

  test('uses the masjid’s date and says so when the phone is elsewhere', async () => {
    await appStore().createMasjid(details({ timezone: 'Pacific/Auckland' }));
    jest.mocked(Date.now).mockReturnValue(Date.UTC(2026, 11, 25, 12));
    await renderApp();
    expect(await title('Saturday 26 December')).toBeOnTheScreen();
    expect(screen.getByText('Times are in the masjid’s timezone, Pacific/Auckland.')).toBeOnTheScreen();
  });

  test('switching masjid shows only that masjid’s times', async () => {
    const a = await appStore().createMasjid(details());
    await appStore().createMasjid(details({ name: 'Al-Huda', ...unplaced }));
    await appStore().saveDays(a.id, [day(TODAY)]);
    const user = await renderApp();
    await screen.findByLabelText(/^Fajr Adhan, 6:15 AM/);
    await user.press(screen.getByRole('button', { name: 'Masjid Noor, Switch masjid' }));
    await user.press(await screen.findByRole('radio', { name: /^Al-Huda/ }));
    expect(await screen.findByRole('button', { name: 'Al-Huda, Switch masjid' })).toBeOnTheScreen();
    expect(await title('No times for today yet')).toBeOnTheScreen();
    expect(screen.queryByLabelText(/^Fajr Adhan/)).not.toBeOnTheScreen();
  });

  test('a store that cannot be read offers a retry', async () => {
    jest.spyOn(appStore(), 'listMasjids').mockRejectedValueOnce(new Error('disk'));
    const user = await renderApp();
    await user.press(await screen.findByRole('button', { name: 'Try again' }));
    expect(await title('Your masjid’s own prayer times')).toBeOnTheScreen();
  });
});

describe('opened by a link', () => {
  test.each(['/masjids', '/masjid/new', '/masjid/ID/timetable', '/masjid/ID/history', '/masjid/ID/edit'])('%s still has Today behind it', async (url) => {
    const { id } = await appStore().createMasjid(details(unplaced));
    await renderApp(url.replace('ID', id));
    await waitFor(() => expect(router.canGoBack()).toBe(true));
    await act(async () => router.back());
    expect(await title('No times for today yet')).toBeOnTheScreen();
    expect(router.canGoBack()).toBe(false);
  });

  test('a tab opens as a tab, with the others beside it', async () => {
    await appStore().createMasjid(details(unplaced));
    await renderApp('/settings');
    expect(await title('Appearance')).toBeOnTheScreen();
    await act(async () => router.navigate('/dates'));
    expect(await title('December 2026')).toBeOnTheScreen();
    await act(async () => router.navigate('/'));
    expect(await title('No times for today yet')).toBeOnTheScreen();
  });

  test('a tab opened before there is a masjid is not a dead end', async () => {
    const user = await renderApp('/dates');
    await user.press(await screen.findByRole('button', { name: 'Add a masjid' }));
    expect(await screen.findByLabelText('Name')).toBeOnTheScreen();
    await act(async () => router.back());
    await act(async () => router.navigate('/settings'));
    expect(await title('Appearance')).toBeOnTheScreen();
  });
});

test('the month’s saved dates open as a list, in order, with unconfirmed estimates counted', async () => {
  const { id } = await appStore().createMasjid(details());
  await appStore().saveDays(id, [day('2026-12-20'), day('2026-12-24', {
    source: 'estimate_confirmed', estimatedAdhans: ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'],
  })]);
  const user = await renderApp('/dates');
  const list = await screen.findByRole('button', { name: '2 saved dates in December' });
  expect(screen.queryByRole('button', { name: /2026, Fajr/ })).not.toBeOnTheScreen();
  await user.press(list);
  const rows = await screen.findAllByRole('button', { name: /2026, Fajr/ });
  expect(rows.map((r) => r.props.accessibilityLabel)).toEqual([
    'Sunday, 20 December 2026, Fajr 6:15 AM, Maghrib 3:56 PM',
    'Thursday, 24 December 2026, Fajr 6:15 AM, Maghrib 3:56 PM, 6 estimates',
  ]);
  expect(screen.queryByText(/confirmed/i)).not.toBeOnTheScreen();
  expect(screen.getByRole('button', { name: 'Sunday, 20 December 2026, 11 Rajab 1448 AH, times saved' })).toBeOnTheScreen();
  expect(screen.getByRole('button', { name: 'Friday, 25 December 2026, 16 Rajab 1448 AH, today, estimated' })).toBeOnTheScreen();
  // The list is of the month in the calendar.
  await user.press(screen.getByRole('button', { name: 'Next month' }));
  expect(screen.queryByRole('button', { name: /saved dates? in/ })).not.toBeOnTheScreen();
});

describe('“Add times” on Dates', () => {
  const add = async (user: Awaited<ReturnType<typeof renderApp>>, way: RegExp) => {
    await user.press(await screen.findByRole('button', { name: 'Add times' }));
    await user.press(await screen.findByRole('button', { name: way }));
  };

  test('typing one day starts at the first date from today with nothing saved, and fills in no time', async () => {
    const { id } = await appStore().createMasjid(details());
    await appStore().saveDays(id, [day('2026-12-24'), day(TODAY), day('2026-12-26'), day('2026-12-28')]);
    const user = await renderApp('/dates');
    await add(user, /^Type one day, Starts at Sunday 27 December/);
    expect(await screen.findByRole('button', { name: 'Date, Sunday, 27 December 2026' })).toBeOnTheScreen();
    expect(screen.getAllByRole('button', { name: /, Not set$/ })).toHaveLength(12);
    expect(screen.queryByText('Estimate')).not.toBeOnTheScreen();
    expect(await appStore().getDay(id, '2026-12-27')).toBeNull();
  });

  test('a date in the past with nothing saved is not where it starts', async () => {
    await appStore().createMasjid(details());
    const user = await renderApp('/dates');
    await add(user, /^Type one day, Starts at Friday 25 December/);
    expect(await screen.findByRole('button', { name: 'Date, Friday, 25 December 2026' })).toBeOnTheScreen();
  });

  test('a whole month starts from its photos', async () => {
    await appStore().createMasjid(details());
    const user = await renderApp('/dates');
    await add(user, /^Whole month/);
    expect(await screen.findByRole('button', { name: 'Choose photos' })).toBeOnTheScreen();
  });
});

test('a date is deleted from inside it, after confirmation, and the others stay', async () => {
  const ask = dialogs();
  const { id } = await appStore().createMasjid(details());
  await appStore().saveDays(id, [day('2026-12-20'), day('2026-12-24')]);
  const user = await renderApp(`/masjid/${id}/history`);
  await user.press(await screen.findByRole('button', { name: '2 saved dates in December' }));
  await user.press(await screen.findByRole('button', { name: /^Thursday, 24 December 2026, Fajr/ }));
  await user.press(await screen.findByRole('button', { name: /^Correct the saved times/ }));
  await user.press(await screen.findByRole('button', { name: 'Delete this date’s times' }));
  expect(ask.title()).toBe('Delete times for Thursday, 24 December 2026?');
  expect(await appStore().history(id)).toHaveLength(2);
  await ask.press('Delete');
  // Back on the page it was opened from, which now has only an estimate to show.
  expect(await screen.findByRole('button', { name: /^Add this date’s times/ })).toBeOnTheScreen();
  await act(async () => router.back());
  expect(await screen.findAllByRole('button', { name: /2026, Fajr/ })).toHaveLength(1);
  expect(await appStore().getDay(id, '2026-12-20')).not.toBeNull();
  expect(await appStore().getDay(id, '2026-12-24')).toBeNull();
});

test('a date that could not be deleted stays open and says so', async () => {
  const ask = dialogs();
  const { id } = await appStore().createMasjid(details());
  await appStore().saveDays(id, [day(TODAY)]);
  jest.spyOn(appStore(), 'deleteDay').mockRejectedValueOnce(new Error('disk'));
  const user = await renderApp(`/masjid/${id}/timetable`);
  await user.press(await screen.findByRole('button', { name: 'Delete this date’s times' }));
  await ask.press('Delete');
  expect(ask.title()).toBe('Not deleted');
  expect(screen.getByRole('button', { name: 'Save changes' })).toBeOnTheScreen();
});

describe('masjids', () => {
  const more = async (user: Awaited<ReturnType<typeof renderApp>>, name: string) => {
    await user.press(await screen.findByRole('button', { name: `More for ${name}` }));
    await user.press(await screen.findByRole('button', { name: 'Delete masjid' }));
  };

  test('the one in use is shown apart, and another can be used instead', async () => {
    await appStore().createMasjid(details());
    const b = await appStore().createMasjid(details({ name: 'Al-Huda', city: null, country: null }));
    const user = await renderApp('/masjids');
    expect(await screen.findByText('London, United Kingdom. Showing on Today')).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Use this, Al-Huda' }));
    expect(await screen.findByText('Showing on Today')).toBeOnTheScreen();
    expect((await appStore().settings()).activeMasjidId).toBe(b.id);
    expect(screen.getByRole('button', { name: 'Use this, Masjid Noor' })).toBeOnTheScreen();
  });

  test('the one in use opens its details, and the screen offers another', async () => {
    await appStore().createMasjid(details());
    const user = await renderApp('/masjids');
    await user.press(await screen.findByRole('button', { name: 'Masjid Noor, London, United Kingdom. Showing on Today' }));
    expect(await screen.findByLabelText(/^Name/)).toHaveDisplayValue('Masjid Noor');
    await act(async () => router.back());
    await user.press(await screen.findByRole('button', { name: 'Add another masjid' }));
    expect(await screen.findByLabelText('Name')).toHaveDisplayValue('');
  });

  test('deleting the active masjid requires choosing the next one', async () => {
    const a = await appStore().createMasjid(details());
    const b = await appStore().createMasjid(details({ name: 'Al-Huda' }));
    const user = await renderApp('/masjids');
    await more(user, 'Masjid Noor');
    await user.press(await screen.findByRole('button', { name: 'Delete masjid' }));
    expect(screen.getByText('Choose the next masjid first.')).toBeOnTheScreen();
    expect(await appStore().getMasjid(a.id)).not.toBeNull();

    await user.press(screen.getByRole('radio', { name: /^Al-Huda/ }));
    await user.press(screen.getByRole('button', { name: 'Delete masjid' }));
    await waitFor(() => expect(screen.queryByText('Masjid Noor')).not.toBeOnTheScreen());
    expect((await appStore().settings()).activeMasjidId).toBe(b.id);
  });

  test('deleting another masjid does not ask for a next one', async () => {
    const a = await appStore().createMasjid(details());
    await appStore().createMasjid(details({ name: 'Al-Huda' }));
    const user = await renderApp('/masjids');
    await more(user, 'Al-Huda');
    expect(screen.queryByText('Choose which masjid to show on Today')).not.toBeOnTheScreen();
    await user.press(await screen.findByRole('button', { name: 'Delete masjid' }));
    await waitFor(() => expect(screen.queryByText('Al-Huda')).not.toBeOnTheScreen());
    expect((await appStore().settings()).activeMasjidId).toBe(a.id);
  });

  test('the delete sheet cannot be closed while it is deleting', async () => {
    await appStore().createMasjid(details());
    let finish = () => {};
    jest.spyOn(appStore(), 'deleteMasjid').mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    const user = await renderApp('/masjids');
    await more(user, 'Masjid Noor');
    await user.press(await screen.findByRole('button', { name: 'Delete masjid' }));
    await user.press(screen.getByRole('button', { name: 'Close' }));
    await user.press(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByText('Delete Masjid Noor?')).toBeOnTheScreen();
    await act(async () => finish());
    await waitFor(() => expect(screen.queryByText('Delete Masjid Noor?')).not.toBeOnTheScreen());
  });

  test('deleting the last masjid returns to welcome', async () => {
    await appStore().createMasjid(details(unplaced));
    const user = await renderApp();
    await screen.findByText('No times for today yet');
    await act(async () => router.push('/masjids'));
    await more(user, 'Masjid Noor');
    expect(screen.getByText('This is your only masjid. You will go back to the welcome screen.')).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Delete masjid' }));
    expect(await title('Your masjid’s own prayer times')).toBeOnTheScreen();
  });
});

test('going back with unsaved times asks first, and saving does not', async () => {
  const ask = dialogs();
  const { id } = await appStore().createMasjid(details());
  await appStore().saveDays(id, [day(TODAY)]);
  const user = await renderApp();
  await user.press(await screen.findByRole('button', { name: 'Edit times for Friday, 25 December 2026' }));
  await user.press(await screen.findByRole('button', { name: /^Correct the saved times/ }));
  await pick(/^Dhuhr Iqama, 12:45 PM/, '1:00 PM');
  await act(async () => router.back());
  expect(ask.title()).toBe('Leave without saving?');
  expect(screen.getByRole('button', { name: 'Save changes' })).toBeOnTheScreen();

  await user.press(screen.getByRole('button', { name: 'Save changes' }));
  expect(await screen.findByLabelText(/^Dhuhr Iqama, 1:00 PM/)).toBeOnTheScreen();
  expect(screen.queryByRole('button', { name: 'Save changes' })).not.toBeOnTheScreen();
  expect(ask.alert).toHaveBeenCalledTimes(1);
});

describe('settings', () => {
  test('each row of the masjid says what is chosen now', async () => {
    const { id } = await appStore().createMasjid(details());
    await appStore().createMasjid(details({ name: 'Al-Huda' }));
    await renderApp('/settings');
    const row = (name: string) => screen.findByRole('button', { name });
    for (const name of [
      'Masjids, Masjid Noor and 1 more', 'Adhan estimates, Automatic', 'Hijri date, As calculated',
      'Iqama rules, Same gap as last saved', 'Reminders, Not set up yet',
    ]) expect(await row(name)).toBeOnTheScreen();

    await act(async () => {
      await appStore().setHijri(id, { offset: -1, advanceAtMaghrib: true });
      await appStore().setIqamaRule(id, 'asr', { kind: 'gap', minutes: 15 });
    });
    expect(await row('Hijri date, 1 day behind')).toBeOnTheScreen();
    expect(await row('Iqama rules, Different for each prayer')).toBeOnTheScreen();
  });

  test('24-hour format applies to times and the number pad', async () => {
    const { id } = await appStore().createMasjid(details());
    await appStore().saveDays(id, [day(TODAY)]);
    const user = await renderApp('/settings');
    await user.press(await screen.findByRole('radio', { name: '24-hour' }));
    expect(await screen.findByRole('radio', { name: '24-hour', checked: true })).toBeOnTheScreen();
    expect((await appStore().settings()).timeFormat).toBe('24h');
    await act(async () => router.push(`/masjid/${id}/timetable`));
    await user.press(await screen.findByRole('button', { name: 'Asr Adhan, 13:45' }));
    await waitFor(() => expect(screen.getAllByLabelText('Asr Adhan, 13:45')).toHaveLength(2)); // the field and the pad
    expect(screen.queryByRole('radio', { name: 'AM' })).not.toBeOnTheScreen();
    await typeDigits('1355');
    await user.press(screen.getByRole('button', { name: 'Done' }));
    expect(await screen.findByRole('button', { name: 'Asr Adhan, 13:55' })).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Isha Adhan, 17:40' }));
    await typeDigits('2460');
    expect(screen.getByText('That is not a time. Check the digits.')).toBeOnTheScreen();
  });

  test('a new language waits for a restart and says so', async () => {
    const user = await renderApp('/settings');
    await user.press(await screen.findByRole('radio', { name: 'العربية' }));
    expect(await screen.findByText('Restart to change language')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Restart now' })).toBeOnTheScreen();
    expect(screen.getByText('Appearance')).toBeOnTheScreen();
    await user.press(screen.getAllByRole('radio', { name: 'English' })[0]!);
    await waitFor(() => expect(screen.queryByText('Restart to change language')).not.toBeOnTheScreen());
  });
});
