import { act, screen, waitFor, within } from '@testing-library/react-native';
import { router } from 'expo-router';

import { appStore, barTitle, day, details, dialogs, enterAdhans, freshStore, NOW, phoneScreen, pick, renderApp, TODAY, typeDigits } from '../testing';

jest.mock('@/data/app', () => ({ openAppStore: async () => jest.requireActual('../testing').appStore() }));
jest.mock('expo-localization', () => jest.requireActual('../testing').localizationMock());

let id: string;
const url = () => `/masjid/${id}/timetable`;
const field = (name: RegExp) => screen.findByRole('button', { name });

beforeEach(async () => {
  jest.spyOn(Date, 'now').mockReturnValue(NOW);
  id = (await (await freshStore()).createMasjid(details())).id;
});
afterEach(async () => {
  jest.restoreAllMocks();
  await appStore().close();
});

test('opens on today with every field visibly empty, and Salah marked as optional', async () => {
  await renderApp(url());
  expect(await screen.findByRole('button', { name: 'Date, Friday, 25 December 2026' })).toBeOnTheScreen();
  const labels = [
    'Fajr Adhan', 'Fajr Iqama', 'Sunrise', 'Dhuhr Adhan', 'Dhuhr Iqama', 'Asr Adhan', 'Asr Iqama',
    'Maghrib Adhan', 'Maghrib Iqama', 'Isha Adhan', 'Isha Iqama', 'Jumu’ah Khutbah',
  ];
  for (const label of labels) expect(screen.getByRole('button', { name: `${label}, Not set` })).toBeOnTheScreen();
  expect(screen.getAllByText('–')).toHaveLength(labels.length);
  expect(screen.queryByText('Estimate')).not.toBeOnTheScreen();
  expect(within(screen.getByRole('button', { name: 'Jumu’ah Salah, Optional' })).getByText('Optional')).toBeOnTheScreen();
});

test.each([['normal', 1, 2], ['double', 2, 10]])('at %s text size every field stays reachable', async (_name, fontScale, headings) => {
  phoneScreen({ fontScale });
  await renderApp(url());
  await field(/^Fajr Adhan/);
  // Headings are for the eye only: every time already says which it is. Half of them are Home's, underneath.
  expect(screen.getAllByText('Iqama', { includeHiddenElements: true })).toHaveLength(headings);
  expect(screen.queryByText('Iqama')).not.toBeOnTheScreen();
  expect(screen.getByRole('button', { name: 'Maghrib Iqama, Not set' })).toBeOnTheScreen();
});

describe('the number pad', () => {
  const key = (name: string) => screen.getByRole('keyboardkey', { name });

  test('opens blank and will not set a half-typed time', async () => {
    const user = await renderApp(url());
    await user.press(await field(/^Fajr Adhan/));
    expect(screen.getByText('–:––')).toBeOnTheScreen();
    await typeDigits('6');
    expect(screen.getAllByText('–:–6')).toHaveLength(2); // on the pad, and in the field being filled in
    await user.press(screen.getByRole('button', { name: 'Done' }));
    expect(screen.getByText('Type the hour and the minutes.')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Save times' })).not.toBeOnTheScreen();
  });

  test('starts on the usual half of the day, follows the hour, and stops once the user chooses', async () => {
    const user = await renderApp(url());
    const half = () => screen.getByRole('radio', { checked: true }).props.accessibilityLabel;
    await user.press(await field(/^Fajr Adhan/));
    expect(half()).toBe('AM');
    await user.press(await field(/^Dhuhr Adhan/));
    expect(half()).toBe('PM');
    await typeDigits('1150');
    expect(half()).toBe('AM');
    await user.press(screen.getByRole('radio', { name: 'PM' }));
    await user.press(key('Delete last digit'));
    await typeDigits('5');
    expect(half()).toBe('PM');
    await user.press(screen.getByRole('button', { name: 'Done' }));
    expect(await field(/^Dhuhr Adhan, 11:55 PM/)).toBeOnTheScreen();
  });

  test('Next follows the board, setting what was typed and skipping what was not', async () => {
    const user = await renderApp(url());
    await user.press(await field(/^Fajr Adhan/));
    await typeDigits('615');
    await user.press(screen.getByRole('button', { name: 'Next: Fajr Iqama' }));
    expect(await field(/^Fajr Adhan, 6:15 AM$/)).toBeOnTheScreen();
    for (const next of ['Dhuhr Adhan', 'Dhuhr Iqama', 'Asr Adhan', 'Asr Iqama', 'Maghrib Adhan', 'Maghrib Iqama', 'Isha Adhan', 'Isha Iqama', 'Sunrise', 'Jumu’ah Khutbah', 'Jumu’ah Salah']) {
      await user.press(screen.getByRole('button', { name: `Next: ${next}` }));
    }
    expect(screen.queryByRole('button', { name: /^Next: / })).not.toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Done' }));
    expect(screen.getAllByRole('button', { name: /, Not set$/ })).toHaveLength(11);
    expect(screen.getByRole('button', { name: 'Save times' })).toBeOnTheScreen();
  });

  test('tapping another field sets the one before it, unless it is only half typed', async () => {
    const user = await renderApp(url());
    await user.press(await field(/^Asr Iqama/));
    await typeDigits('215');
    await user.press(await field(/^Isha Iqama/));
    expect(await field(/^Asr Iqama, 2:15 PM/)).toBeOnTheScreen();
    await typeDigits('7');
    await user.press(await field(/^Fajr Adhan/));
    expect(screen.getByText('Type the hour and the minutes.')).toBeOnTheScreen();
    expect(await field(/^Isha Iqama, Not set/)).toBeSelected();
  });

  test('an impossible time says so and stays', async () => {
    const user = await renderApp(url());
    await user.press(await field(/^Asr Adhan/));
    await typeDigits('375');
    expect(screen.getByText('That is not a time. Check the digits.')).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Next: Asr Iqama' }));
    expect(await field(/^Asr Adhan, Not set/)).toBeSelected();
    await user.press(key('Delete last digit'));
    await user.press(key('Delete last digit'));
    expect(screen.queryByText('That is not a time. Check the digits.')).not.toBeOnTheScreen();
    await typeDigits('45');
    await user.press(screen.getByRole('button', { name: 'Next: Asr Iqama' }));
    expect(await field(/^Asr Adhan, 3:45 PM/)).toBeOnTheScreen();
  });

  test('the first digit replaces a time that was there, and moving on without typing keeps it', async () => {
    const user = await renderApp(url());
    await pick(/^Isha Iqama/, '7:47 PM');
    await user.press(await field(/^Isha Iqama, 7:47 PM/));
    await user.press(screen.getByRole('button', { name: 'Done' }));
    expect(await field(/^Isha Iqama, 7:47 PM/)).toBeOnTheScreen();
    await user.press(await field(/^Isha Iqama, 7:47 PM/));
    await user.press(screen.getByRole('radio', { name: 'PM' }));
    await typeDigits('800');
    await user.press(screen.getByRole('button', { name: 'Done' }));
    expect(await field(/^Isha Iqama, 8:00 PM/)).toBeOnTheScreen();
  });

  test('typed digits count as unsaved work', async () => {
    const ask = dialogs();
    const user = await renderApp(url());
    await user.press(await field(/^Asr Adhan/));
    await typeDigits('34');
    await act(async () => router.back());
    expect(ask.title()).toBe('Leave without saving?');
  });
});

test('missing Adhan times block saving, beside the field and in the summary', async () => {
  const user = await renderApp(url());
  await pick(/^Fajr Adhan/, '6:15 AM');
  await user.press(screen.getByRole('button', { name: 'Save times' }));
  expect(await screen.findByText('Fix 5 things before saving')).toBeOnTheScreen();
  expect(screen.getByRole('button', { name: 'Isha Adhan, Not set, Isha Adhan needs a time.' })).toBeOnTheScreen();
  expect(screen.queryByRole('button', { name: 'Save anyway' })).not.toBeOnTheScreen();
  expect(await appStore().getDay(id, TODAY)).toBeNull();
});

test('an Iqama before its Adhan blocks saving until it is corrected', async () => {
  const user = await renderApp(url());
  await enterAdhans();
  await pick(/^Dhuhr Iqama/, '11:45 AM');
  await user.press(screen.getByRole('button', { name: 'Save times' }));
  expect(await screen.findByText('Fix 1 thing before saving')).toBeOnTheScreen();
  expect(await appStore().getDay(id, TODAY)).toBeNull();

  await pick(/^Dhuhr Iqama/, '12:25 PM');
  expect(screen.queryByText('Fix 1 thing before saving')).not.toBeOnTheScreen();
  await user.press(screen.getByRole('button', { name: 'Save times' }));
  await waitFor(async () => expect((await appStore().getDay(id, TODAY))?.iqama).toEqual({ dhuhr: 745 }));
});

test('a warning is saved only once accepted, and a second tap on Save does not accept it', async () => {
  const user = await renderApp(url());
  await enterAdhans();
  await pick(/^Isha Iqama/, '7:30 PM');
  await user.press(screen.getByRole('button', { name: 'Save times' }));
  expect(await screen.findByText('Check 1 thing')).toBeOnTheScreen();
  await user.press(screen.getByRole('button', { name: 'Save times' }));
  expect(await appStore().getDay(id, TODAY)).toBeNull();

  await user.press(screen.getByRole('button', { name: 'Save anyway' }));
  await waitFor(async () => expect((await appStore().getDay(id, TODAY))?.acceptedWarnings).toEqual(['gap_over_90']));
});

test('gap badge and spoken label describe an Iqama', async () => {
  await renderApp(url());
  await pick(/^Dhuhr Adhan/, '12:25 PM');
  await pick(/^Dhuhr Iqama/, '12:45 PM');
  expect(screen.getByRole('button', { name: 'Dhuhr Iqama, 12:45 PM, 20 minutes after Adhan' })).toBeOnTheScreen();
  expect(screen.getByText('20 min')).toBeOnTheScreen();
});

test('the optional Salah time is saved when set, and gone when cleared', async () => {
  const user = await renderApp(url());
  await enterAdhans();
  await pick(/^Jumu’ah Khutbah/, '1:00 PM');
  await pick(/^Jumu’ah Salah, Optional$/, '1:30 PM');
  expect(await field(/^Jumu’ah Salah, 1:30 PM/)).toBeOnTheScreen();
  await user.press(screen.getByRole('button', { name: 'Save times' }));
  await waitFor(async () => expect(await appStore().getDay(id, TODAY)).toMatchObject({ khutbah: 780, jumuahSalah: 810 }));

  await act(async () => router.push(url() as never));
  await user.press(await field(/^Jumu’ah Salah, 1:30 PM/));
  await user.press(screen.getByRole('keyboardkey', { name: 'Clear' }));
  await user.press(screen.getByRole('button', { name: 'Done' }));
  expect(await field(/^Jumu’ah Salah, Optional$/)).toBeOnTheScreen();
  await user.press(screen.getByRole('button', { name: 'Save changes' }));
  await waitFor(async () => expect((await appStore().getDay(id, TODAY))?.jumuahSalah ?? null).toBeNull());
  expect((await appStore().getDay(id, TODAY))?.khutbah).toBe(780);
});

test('a time can be cleared back to empty', async () => {
  const user = await renderApp(url());
  await pick(/^Asr Iqama/, '2:15 PM');
  await user.press(await field(/^Asr Iqama, 2:15 PM/));
  await user.press(screen.getByRole('keyboardkey', { name: 'Clear' }));
  await user.press(screen.getByRole('button', { name: 'Done' }));
  expect(await field(/^Asr Iqama, Not set/)).toBeOnTheScreen();
});

test('an Isha that could belong to either side of midnight is asked about, not guessed', async () => {
  const user = await renderApp(url());
  await pick(/^Isha Adhan/, '12:20 AM');
  expect(screen.getByText('Which night is 12:20 AM?')).toBeOnTheScreen();
  await user.press(screen.getByRole('button', { name: /^After midnight, going into Saturday/ }));
  expect(await field(/^Isha Adhan, 12:20 AM \(next day\)/)).toBeOnTheScreen();
});

test('Isha typed as 5:40 AM in a London winter is asked about, with the evening offered', async () => {
  const user = await renderApp(url());
  await enterAdhans();
  await pick(/^Isha Adhan/, '5:40 AM');
  expect(screen.getByText('Which night is 5:40 AM?')).toBeOnTheScreen();
  await user.press(screen.getByRole('button', { name: '5:40 PM, Friday, 25 December 2026' }));
  expect(await field(/^Isha Adhan, 5:40 PM$/)).toBeOnTheScreen();
});

test('a wrong answer to that question is still caught before saving', async () => {
  const user = await renderApp(url());
  await enterAdhans();
  await pick(/^Isha Adhan/, '5:40 AM');
  await user.press(screen.getByRole('button', { name: /^After midnight/ }));
  await user.press(screen.getByRole('button', { name: 'Save times' }));
  expect(await screen.findByText('Check 1 thing')).toBeOnTheScreen();
  expect(screen.getAllByText('Isha Adhan is after midnight and many hours after Maghrib. Check AM and PM.').length).toBeGreaterThan(0);
  expect(await appStore().getDay(id, TODAY)).toBeNull();
});

test('changing the phone’s clock format while the picker is open does not change the time', async () => {
  const user = await renderApp(url());
  await pick(/^Asr Iqama/, '3:45 PM');
  await user.press(await field(/^Asr Iqama, 3:45 PM/));
  await act(async () => void (await appStore().updateSettings({ timeFormat: '24h' })));
  expect(await screen.findByRole('radio', { name: 'PM' })).toBeOnTheScreen();
  // Still true after Next, and for what is typed there.
  await user.press(screen.getByRole('button', { name: 'Next: Maghrib Adhan' }));
  expect(screen.getByRole('radio', { name: 'PM' })).toBeOnTheScreen();
  await typeDigits('356');
  await user.press(screen.getByRole('button', { name: 'Done' }));
  expect(await field(/^Maghrib Adhan, 15:56/)).toBeOnTheScreen();
  expect(await field(/^Asr Iqama, 15:45/)).toBeOnTheScreen();
});

describe('Stockholm in June', () => {
  const june = '2026-06-21';
  beforeEach(async () => {
    id = (await appStore().createMasjid(details({ city: 'Stockholm', timezone: 'Europe/Stockholm', latitude: 59.33, longitude: 18.07 }))).id;
  });
  const enter = async () => {
    await pick(/^Fajr Adhan/, '2:30 AM');
    await pick(/^Sunrise/, '3:31 AM');
    await pick(/^Dhuhr Adhan/, '12:50 PM');
    await pick(/^Asr Adhan/, '5:25 PM');
    await pick(/^Maghrib Adhan/, '10:08 PM');
    await pick(/^Isha Adhan/, '11:59 PM');
    await pick(/^Isha Iqama/, '1:00 AM');
  };

  test('a calculated next Fajr never overrides the times typed', async () => {
    const user = await renderApp(`${url()}?date=${june}`);
    await enter();
    expect(await field(/^Isha Iqama, 1:00 AM \(next day\)/)).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Save times' }));
    await waitFor(async () => expect((await appStore().getDay(id, june))?.iqama).toEqual({ isha: 1500 }));
  });

  test('nor does an estimated Fajr saved for the next day', async () => {
    await appStore().saveDays(id, [day('2026-06-22', {
      adhan: { fajr: 50, sunrise: 211, dhuhr: 770, asr: 1045, maghrib: 1328, isha: 1439 }, iqama: {}, estimatedAdhans: ['fajr'],
    })]);
    await renderApp(`${url()}?date=${june}`);
    await enter();
    expect(await field(/^Isha Iqama, 1:00 AM \(next day\)/)).toBeOnTheScreen();
  });

  test('a calculated start leaves Fajr and Isha empty and says why', async () => {
    await renderApp(`${url()}?date=${june}&method=muslim_world_league&asr=standard`);
    expect(await screen.findByText('The sun does not get low enough for a calculated Fajr on this date.')).toBeOnTheScreen();
    expect(screen.getByText('The sun does not get low enough for a calculated Isha on this date.')).toBeOnTheScreen();
    expect(screen.queryByText(/^Some times could not be calculated/)).not.toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Fajr Adhan, Not set' })).toBeOnTheScreen();
    expect(screen.getAllByText('Estimate')).toHaveLength(4);
  });
});

test('copying from history fills the editor and saves nothing', async () => {
  await appStore().saveDays(id, [day('2026-12-24'), day('2026-12-20'), day(TODAY)]);
  await appStore().deleteDay(id, TODAY);
  const user = await renderApp(url());
  await user.press(await screen.findByRole('button', { name: 'Copy a day' }));
  const rows = await screen.findAllByRole('button', { name: /December 2026, Fajr/ });
  expect(rows.map((r) => r.props.accessibilityLabel.slice(0, 26))).toEqual(['Thursday, 24 December 2026', 'Sunday, 20 December 2026, ']);
  expect(screen.getByText('No other masjid has saved times yet.')).toBeOnTheScreen();

  await user.press(rows[0]!);
  expect(await field(/^Dhuhr Iqama, 12:45 PM, 40 minutes after Adhan/)).toBeOnTheScreen();
  expect(screen.getByText('Times copied from Thursday, 24 December 2026. Nothing is saved yet.')).toBeOnTheScreen();
  expect(await appStore().getDay(id, TODAY)).toBeNull();

  await user.press(screen.getByRole('button', { name: 'Save times' }));
  await waitFor(async () => expect((await appStore().getDay(id, TODAY))?.source).toBe('copy'));
});

test('a copy of a confirmed estimate is still the app’s own guess, until every Adhan is typed over', async () => {
  await appStore().saveDays(id, [day('2026-12-24', { source: 'estimate_confirmed' })]);
  const user = await renderApp(url());
  await user.press(await screen.findByRole('button', { name: 'Copy a day' }));
  await user.press((await screen.findAllByRole('button', { name: /December 2026, Fajr/ }))[0]!);
  await user.press(await screen.findByRole('button', { name: 'Save times' }));
  await waitFor(async () => expect((await appStore().getDay(id, TODAY))?.source).toBe('estimate_confirmed'));
});

test('copies another masjid’s latest day, and asks before replacing what was typed', async () => {
  const ask = dialogs();
  const other = await appStore().createMasjid(details({ name: 'Al-Huda' }));
  await appStore().saveDays(other.id, [day('2026-12-01'), day('2026-12-19', { iqama: { asr: 850 } })]);
  const user = await renderApp(url());
  await pick(/^Fajr Adhan/, '6:00 AM');
  await user.press(screen.getByRole('button', { name: 'Copy a day' }));
  expect(await screen.findByText('No other dates saved here yet.')).toBeOnTheScreen();
  await user.press(screen.getByRole('button', { name: /^Al-Huda, Saturday, 19 December 2026/ }));
  expect(ask.title()).toBe('Replace what you have entered?');
  expect(screen.getByRole('button', { name: /^Fajr Adhan, 6:00 AM/ })).toBeOnTheScreen();
  await ask.press('Replace');
  expect(await field(/^Asr Iqama, 2:10 PM/)).toBeOnTheScreen();
  expect(await appStore().getDay(id, TODAY)).toBeNull();
});

test('a saved date opens for editing and saving replaces only that date', async () => {
  await appStore().saveDays(id, [day(TODAY), day('2026-12-24')]);
  const user = await renderApp(url());
  await pick(/^Dhuhr Iqama, 12:45 PM/, '1:00 PM');
  await user.press(screen.getByRole('button', { name: 'Save changes' }));
  await waitFor(async () => expect((await appStore().getDay(id, TODAY))?.iqama.dhuhr).toBe(780));
  expect((await appStore().getDay(id, '2026-12-24'))?.iqama.dhuhr).toBe(765);
});

test('the title, the line under the date and the button say whether the date has saved times', async () => {
  await appStore().saveDays(id, [day('2026-12-24')]);
  const user = await renderApp(url());
  expect(await screen.findByText('Nothing saved yet')).toBeOnTheScreen();
  expect(barTitle()).toBe('Add times');
  expect(screen.getByRole('button', { name: 'Save times' })).toBeOnTheScreen();
  expect(screen.queryByRole('button', { name: 'Delete this date’s times' })).not.toBeOnTheScreen();

  await user.press(screen.getByRole('button', { name: 'Previous day' }));
  expect(await screen.findByText('Saved')).toBeOnTheScreen();
  expect(barTitle()).toBe('Edit times');
  expect(screen.getByRole('button', { name: 'Save changes' })).toBeOnTheScreen();
  expect(screen.getByRole('button', { name: 'Delete this date’s times' })).toBeOnTheScreen();
});

test('with several masjids the line under the date also says whose times they are', async () => {
  await appStore().createMasjid(details({ name: 'Al-Huda' }));
  await renderApp(url());
  expect(await screen.findByText('Masjid Noor, Nothing saved yet')).toBeOnTheScreen();
});

test('the three ways to fill in a date make room for the pad', async () => {
  const user = await renderApp(url());
  const ways = ['Scan the board', 'Copy a day', 'Whole month'];
  await field(/^Fajr Adhan/);
  for (const name of ways) expect(screen.getByRole('button', { name })).toBeOnTheScreen();
  await user.press(await field(/^Fajr Adhan/));
  for (const name of ways) expect(screen.queryByRole('button', { name })).not.toBeOnTheScreen();
  expect(barTitle()).toBe('Friday 25 December');
});

test('changing date with unsaved times asks first', async () => {
  const ask = dialogs();
  const user = await renderApp(url());
  await user.press(await screen.findByRole('button', { name: 'Next day' }));
  expect(ask.alert).not.toHaveBeenCalled();
  await pick(/^Fajr Adhan/, '6:00 AM');
  await user.press(screen.getByRole('button', { name: 'Next day' }));
  expect(ask.title()).toBe('Leave without saving?');
  expect(screen.getByRole('button', { name: /Saturday, 26 December 2026/ })).toBeOnTheScreen();
  await ask.press('Leave without saving');
  expect(await screen.findByRole('button', { name: /Sunday, 27 December 2026/ })).toBeOnTheScreen();
  expect(screen.getByRole('button', { name: 'Fajr Adhan, Not set' })).toBeOnTheScreen();
});

test('the calendar marks saved dates and opens the one chosen', async () => {
  await appStore().saveDays(id, [day('2026-12-24')]);
  const user = await renderApp(url());
  await user.press(await screen.findByRole('button', { name: /^Date,/ }));
  await user.press(await screen.findByRole('button', { name: 'Thursday, 24 December 2026, times saved' }));
  expect(await field(/^Fajr Adhan, 6:15 AM/)).toBeOnTheScreen();
});

describe('estimates', () => {
  test('a calculated start marks every Adhan as an estimate and leaves Iqama empty', async () => {
    await renderApp(`${url()}?method=muslim_world_league&asr=standard&first=1`);
    for (const name of [/^Fajr Adhan, .*Estimate/, /^Sunrise, .*Estimate/, /^Isha Adhan, .*Estimate/]) expect(await field(name)).toBeOnTheScreen();
    expect(screen.getAllByText('Estimate')).toHaveLength(6);
    expect(screen.getByRole('button', { name: 'Fajr Iqama, Not set' })).toBeOnTheScreen();
    expect(await appStore().getDay(id, TODAY)).toBeNull();
  });

  test('the mark is saved, survives reopening, and goes once the user sets that time', async () => {
    await appStore().saveDays(id, [day(TODAY, { estimatedAdhans: ['fajr'] })]);
    const user = await renderApp(url());
    const fajr = await field(/^Fajr Adhan, 6:15 AM, Estimate/);
    expect(within(fajr).getByText('Estimate')).toBeOnTheScreen();
    expect(fajr).toHaveStyle({ borderStyle: 'dashed' });

    // Passing over it changes nothing; only saying so, or typing, makes it the masjid's.
    await user.press(fajr);
    await user.press(screen.getByRole('radio', { name: 'AM' }));
    await user.press(screen.getByRole('button', { name: 'Next: Fajr Iqama' }));
    await user.press(screen.getByRole('button', { name: 'Done' }));
    expect(await field(/^Fajr Adhan, 6:15 AM, Estimate/)).toHaveStyle({ borderStyle: 'dashed' });

    await user.press(await field(/^Fajr Adhan/));
    await user.press(screen.getByRole('button', { name: 'My masjid uses this time' }));
    await user.press(screen.getByRole('button', { name: 'Done' }));
    expect(await field(/^Fajr Adhan, 6:15 AM$/)).not.toHaveStyle({ borderStyle: 'dashed' });
    await user.press(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(async () => expect((await appStore().getDay(id, TODAY))?.estimatedAdhans).toEqual([]));
  });

  test('an unrecognised method in the link fills in nothing', async () => {
    await renderApp(`${url()}?method=nonsense&asr=standard`);
    expect(await field(/^Fajr Adhan, Not set/)).toBeOnTheScreen();
  });
});

describe('an Iqama as minutes after the Adhan', () => {
  const pad = (label: string | RegExp) => screen.findByLabelText(label);

  test('is typed as minutes, shown as a time, and stays so for the next Iqama', async () => {
    await appStore().saveDays(id, [day(TODAY, { iqama: { dhuhr: 750 } })]);
    const user = await renderApp(url());
    await user.press(await field(/^Fajr Adhan/));
    expect(screen.queryByRole('radio', { name: 'Minutes after Adhan' })).not.toBeOnTheScreen(); // an Adhan is a time
    await user.press(screen.getByRole('button', { name: 'Next: Fajr Iqama' }));
    await user.press(screen.getByRole('radio', { name: 'Minutes after Adhan' }));
    expect(screen.queryByRole('radio', { name: 'AM' })).not.toBeOnTheScreen();
    await typeDigits('20');
    expect(await pad('Fajr Iqama, 20 minutes after Adhan, 6:35 AM')).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Next: Dhuhr Adhan' }));
    expect(await field(/^Fajr Iqama, 6:35 AM/)).toBeOnTheScreen();
    // The time that is there, said in minutes. Passing over it changes nothing.
    await user.press(screen.getByRole('button', { name: 'Next: Dhuhr Iqama' }));
    expect(await pad('Dhuhr Iqama, 25 minutes after Adhan, 12:30 PM')).toBeOnTheScreen();
    await user.press(screen.getByRole('radio', { name: 'Time' }));
    expect(screen.getAllByText('12:30').length).toBeGreaterThan(0);
    await user.press(screen.getByRole('button', { name: 'Done' }));
    await user.press(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(async () => expect((await appStore().getDay(id, TODAY))?.iqama).toEqual({ fajr: 395, dhuhr: 750 }));
  });

  test('needs the Adhan, and what was typed comes along when the way is changed', async () => {
    await appStore().saveDays(id, [day(TODAY)]);
    const user = await renderApp(url());
    await user.press(await field(/^Isha Iqama/));
    await typeDigits('8');
    await user.press(screen.getByRole('radio', { name: 'Minutes after Adhan' }));
    expect((await screen.findAllByLabelText(/^Isha Iqama, Not set/)).length).toBeGreaterThan(0); // half a time says nothing
    await typeDigits('5');
    await user.press(screen.getByRole('radio', { name: 'Time' }));
    expect((await screen.findAllByLabelText(/^Isha Iqama, 5:45 PM/)).length).toBeGreaterThan(0);
    await user.press(screen.getByRole('button', { name: 'Done' }));
    expect(await field(/^Isha Iqama, 5:45 PM/)).toBeOnTheScreen();

    await user.press(await field(/^Asr Adhan/));
    await user.press(screen.getByRole('keyboardkey', { name: 'Clear' }));
    await user.press(screen.getByRole('button', { name: 'Next: Asr Iqama' }));
    expect(screen.queryByRole('radio', { name: 'Minutes after Adhan' })).not.toBeOnTheScreen();
  });
});

describe('Fill in Iqama', () => {
  test('is not there before any Iqama was saved, and waits for the Adhan times', async () => {
    await appStore().saveDays(id, [day('2026-12-20', { iqama: {} })]);
    await renderApp(url());
    await field(/^Fajr Adhan/);
    expect(screen.queryByRole('button', { name: 'Fill in Iqama' })).not.toBeOnTheScreen();
    await appStore().saveDays(id, [day('2026-12-20', { iqama: { fajr: 395 }, ifExists: 'replace' })]);
    expect(await screen.findByRole('button', { name: 'Fill in Iqama' })).toBeDisabled();
    expect(screen.getByText(/^Enter the Adhan times first/)).toBeOnTheScreen();
  });

  test('a filled-in Iqama follows its Adhan when that is corrected', async () => {
    await appStore().saveDays(id, [day('2026-12-20', { iqama: { asr: 960 } })]);
    const user = await renderApp(url());
    await enterAdhans();
    await user.press(await field(/^Fill in Iqama/));
    const before = (await field(/^Asr Iqama, .*Estimate/)).props.accessibilityLabel as string;
    await user.press(await field(/^Asr Adhan/));
    await user.press(screen.getByRole('keyboardkey', { name: 'Clear' }));
    await typeDigits('330');
    await user.press(screen.getByRole('button', { name: 'Done' }));
    const after = (await field(/^Asr Iqama, .*Estimate/)).props.accessibilityLabel as string;
    expect(after).not.toBe(before);
  });

  test('fills only the empty ones, marked until saved, and never learns from them', async () => {
    await appStore().saveDays(id, [day('2026-12-20', { iqama: { fajr: 395, dhuhr: 750, isha: 1070 } })]);
    const user = await renderApp(url());
    await enterAdhans();
    await user.press(await field(/^Dhuhr Iqama/));
    await typeDigits('1245');
    await user.press(screen.getByRole('button', { name: 'Done' }));
    await user.press(await field(/^Fill in Iqama/));
    expect(within(await field(/^Fajr Iqama, .*Estimate/)).getByText('Estimate')).toBeOnTheScreen();
    expect(await field(/^Dhuhr Iqama, 12:45 PM/)).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: /^Dhuhr Iqama.*Estimate/ })).not.toBeOnTheScreen();
    expect(await appStore().getDay(id, TODAY)).toBeNull(); // nothing is saved by it
    // One the user confirms on the pad is theirs.
    await user.press(await field(/^Isha Iqama, .*Estimate/));
    await user.press(screen.getByRole('button', { name: 'My masjid uses this time' }));
    await user.press(screen.getByRole('button', { name: 'Done' }));
    await user.press(screen.getByRole('button', { name: 'Save times' }));
    await waitFor(async () => expect(await appStore().getDay(id, TODAY)).toMatchObject({ iqama: { dhuhr: 765 }, fromEstimate: ['fajrIqama'] }));
  });
});
