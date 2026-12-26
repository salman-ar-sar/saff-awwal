import { screen, waitFor, within } from '@testing-library/react-native';
import { act } from 'react';

import { zone } from '@/core/zone';
import { loadTimes } from '@/services/resolved-days';

import { appStore, barTitle, day, details, freshStore, NOW, renderApp, TODAY, unplaced } from '@/screens/testing';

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

const start = async (over: Parameters<typeof details>[0] = {}) => (await appStore().createMasjid(details(over))).id;
/** Past days as they follow the sun closely enough, so that the estimate for today is a good one. */
const LINE = /^Estimated, from 22 Dec$/;

describe.each(['front_row', 'day_line'] as const)('an unsaved day on the %s', (homeView) => {
  beforeEach(async () => void (await appStore().updateSettings({ homeView })));

  test('says it is estimated and from which date, on the day and on each time', async () => {
    const id = await start();
    await appStore().saveDays(id, [day('2026-12-20'), day('2026-12-22')]);
    await renderApp();
    expect(await screen.findByRole('button', { name: LINE })).toBeOnTheScreen();
    expect(screen.getByLabelText(/^Asr Adhan, 1:4\d PM, Estimate/)).toBeOnTheScreen();
    expect(screen.getByLabelText(/^Dhuhr Iqama, 12:4\d PM, Estimate, \d+ minutes after Adhan/)).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: /^Dhuhr Adhan, 12:0\d PM, Estimate, in about 3 hours/ })).toBeOnTheScreen();
    expect(screen.queryByText('No times for today yet')).not.toBeOnTheScreen();
  });

  test('far from any saved date it says it may be a few minutes out', async () => {
    const id = await start();
    await appStore().saveDays(id, [day('2026-06-10', {
      adhan: { fajr: 165, sunrise: 284, dhuhr: 785, asr: 1040, maghrib: 1277, isha: 1380 }, iqama: {},
    })]);
    await renderApp();
    expect(await screen.findByRole('button', { name: /^Estimated.*from 10 Jun 2026, may be a few minutes out/ })).toBeOnTheScreen();
  });

  test('with nothing saved it is calculated, not from the masjid, and has no Iqama', async () => {
    await start();
    await renderApp();
    expect(await screen.findByRole('button', { name: 'Calculated, not from your masjid' })).toBeOnTheScreen();
    expect(screen.getByLabelText('Dhuhr Iqama, Not set')).toBeOnTheScreen();
    expect(screen.queryByLabelText(/Iqama, \d/)).not.toBeOnTheScreen();
  });

  test('without a location it asks, and says what a location would do', async () => {
    const id = await start(unplaced);
    const user = await renderApp();
    expect(await screen.findByText('No times for today yet')).toBeOnTheScreen();
    expect(screen.getByText(/^If you add the masjid’s location/)).toBeOnTheScreen();
    expect(screen.queryByLabelText(/Adhan, \d/)).not.toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Add the location' }));
    expect(await screen.findByLabelText(/^Name/)).toHaveDisplayValue('Masjid Noor');
    expect(await appStore().getDay(id, TODAY)).toBeNull();
  });

  test('near the pole a missing Fajr and Isha are dashes with the reason, and nothing is made up', async () => {
    await start({ latitude: 69.65, longitude: 18.96, timezone: 'Europe/Oslo' });
    jest.mocked(Date.now).mockReturnValue(Date.UTC(2026, 5, 20, 8));
    await renderApp();
    expect(await screen.findByLabelText('Fajr Adhan, Not set')).toBeOnTheScreen();
    expect(screen.getByLabelText('Isha Adhan, Not set')).toBeOnTheScreen();
    expect(screen.getByText(/^No time (for|can be calculated for) .*Fajr/)).toBeOnTheScreen();
  });
});

describe('confirming an estimate', () => {
  const open = async () => {
    const id = await start();
    await appStore().saveDays(id, [day('2026-12-22')]);
    const user = await renderApp();
    await user.press(await screen.findByRole('button', { name: LINE }));
    return { id, user };
  };

  test('saves only after the board was checked, as a confirmed estimate', async () => {
    const { id, user } = await open();
    // One on the page, which goes straight to the check, and one in the sheet that explains the estimate.
    await user.press((await screen.findAllByRole('button', { name: 'Confirm these times' })).at(-1)!);
    expect(await screen.findByText(/^Check each time against your masjid’s board first/)).toBeOnTheScreen();
    expect(await appStore().getDay(id, TODAY)).toBeNull();
    await user.press(await screen.findByRole('button', { name: 'These match the board' }));
    await waitFor(async () => expect(await appStore().getDay(id, TODAY)).toMatchObject({ source: 'estimate_confirmed', estimatedAdhans: [] }));
    await waitFor(() => expect(screen.queryByRole('button', { name: LINE })).not.toBeOnTheScreen());
    expect(screen.getByLabelText(/^Asr Adhan, 1:4\d PM$/)).toBeOnTheScreen();
  });

  test('leaves a one-day change on top, so it can still be taken back', async () => {
    const id = await start();
    await appStore().saveDays(id, [day('2026-12-22')]);
    await appStore().setOverrides(id, TODAY, { isha: 1300 });
    const user = await renderApp();
    await user.press(await screen.findByRole('button', { name: 'Confirm these times' }));
    await user.press(await screen.findByRole('button', { name: 'These match the board' }));
    await waitFor(async () => expect(await appStore().getDay(id, TODAY)).not.toBeNull());
    expect((await appStore().getDay(id, TODAY))!.adhan.isha).not.toBe(1300);
    expect(await appStore().overridesFor(id, TODAY)).toMatchObject({ isha: 1300 });
  });

  test('fills in what a saved day is missing, keeps its own times, and does not learn from its own work', async () => {
    const id = await start();
    const importId = await appStore().createImport(id, 'monthly', '2026-12', ['page.jpg']);
    await appStore().saveDays(id, [day('2026-12-22', { iqama: { dhuhr: 765, asr: 840 } })]);
    await appStore().saveDays(id, [day(TODAY, { source: 'monthly_scan', importId, estimatedAdhans: ['fajr'], iqama: { dhuhr: 770 } })]);
    const user = await renderApp();
    await user.press(await screen.findByRole('button', { name: 'Confirm these times' }));
    await user.press(await screen.findByRole('button', { name: 'These match the board' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Confirm these times' })).not.toBeOnTheScreen());
    const saved = (await appStore().getDay(id, TODAY))!;
    expect(saved).toMatchObject({ source: 'monthly_scan', photo: 'page.jpg', estimatedAdhans: [], iqama: { dhuhr: 770, asr: 840 } });
    expect([...saved.fromEstimate!].sort()).toEqual(['asrIqama', 'fajr']);
    expect((await loadTimes(appStore(), id)).on('2026-12-26').iqama.asr!.from).toMatchObject({ from: ['2026-12-22'] });
  });

  test('does not write over times saved in the meantime', async () => {
    const { id, user } = await open();
    await user.press((await screen.findAllByRole('button', { name: 'Confirm these times' })).at(-1)!);
    const save = await screen.findByRole('button', { name: 'These match the board' });
    const saveDays = jest.spyOn(appStore(), 'saveDays');
    await user.press(save);
    await waitFor(() => expect(saveDays).toHaveBeenCalled());
    expect(saveDays.mock.calls[0]?.[1][0]?.ifExists).toBe('stop');
    expect(await appStore().getDay(id, TODAY)).not.toBeNull();
  });

  test('or it can be edited: the Adhans are filled in and marked, the Iqamas left blank', async () => {
    const { id, user } = await open();
    await user.press(await screen.findByRole('button', { name: 'Type them' }));
    expect(await screen.findByRole('button', { name: /^Asr Adhan, 1:4\d PM, Estimate/ })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Dhuhr Iqama, Not set' })).toBeOnTheScreen();
    expect(await appStore().getDay(id, TODAY)).toBeNull();
  });
});

describe('around midnight', () => {
  const late = (date: string) => day(date, {
    adhan: { fajr: 150, sunrise: 211, dhuhr: 770, asr: 1045, maghrib: 1328, isha: 1460 }, iqama: { isha: 1480 },
    acceptedWarnings: [],
  });

  test('last night’s Isha still leads after midnight, and then the new day’s Fajr', async () => {
    const id = await start({ timezone: 'Europe/Stockholm', latitude: 59.33, longitude: 18.07 });
    await appStore().saveDays(id, [late('2026-06-20'), late('2026-06-21')]);
    jest.mocked(Date.now).mockReturnValue(zone.toInstant('2026-06-21', 10, 'Europe/Stockholm'));
    await renderApp();
    expect(await screen.findByRole('header', { name: /^Isha Adhan, 12:20 AM.*, in 10 minutes/ })).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'Saturday, 20 June 2026' })).toBeOnTheScreen();
    await act(async () => void jest.advanceTimersByTime(31 * 60_000 + 50));
    expect(await screen.findByRole('header', { name: /^Fajr Adhan, 2:30 AM/ })).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'Sunday, 21 June 2026' })).toBeOnTheScreen();
  });

  test('at midnight the saved day gives way to the next one’s estimate', async () => {
    const id = await start();
    await appStore().saveDays(id, [day(TODAY)]);
    jest.mocked(Date.now).mockReturnValue(Date.UTC(2026, 11, 25, 23, 59, 30));
    await renderApp();
    expect(await screen.findByRole('header', { name: /^Fajr Adhan, Tomorrow, .*Estimate/ })).toBeOnTheScreen();
    await act(async () => void jest.advanceTimersByTime(60_050));
    await waitFor(() => expect(screen.getByRole('header', { name: /^Fajr Adhan, 6:\d\d AM, Estimate, in about/ })).toBeOnTheScreen());
    expect(screen.getByRole('header', { name: 'Saturday, 26 December 2026' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: /^Estimated, from 25 Dec$/ })).toBeOnTheScreen();
  });
});

test('switching masjid never shows the other’s estimates', async () => {
  const a = await start();
  await start({ name: 'Al-Huda', latitude: 21.42, longitude: 39.83, timezone: 'Asia/Riyadh' });
  await appStore().saveDays(a, [day('2026-12-22')]);
  const user = await renderApp();
  const fajr = (await screen.findByLabelText(/^Fajr Adhan, \d/)).props.accessibilityLabel as string;
  await user.press(screen.getByRole('button', { name: 'Masjid Noor, Switch masjid' }));
  await user.press(await screen.findByRole('radio', { name: /^Al-Huda/ }));
  expect(await screen.findByRole('button', { name: 'Al-Huda, Switch masjid' })).toBeOnTheScreen();
  expect(await screen.findByRole('button', { name: 'Calculated, not from your masjid' })).toBeOnTheScreen();
  expect(screen.queryByLabelText(fajr)).not.toBeOnTheScreen();
  expect(screen.queryByText(/22 Dec/)).not.toBeOnTheScreen();
});

describe('a date opened from Dates', () => {
  test('shows its estimate with the same label, and is not saved by being read', async () => {
    const id = await start();
    await appStore().saveDays(id, [day('2026-12-22')]);
    const user = await renderApp('/dates');
    await user.press(await screen.findByRole('button', { name: /^Wednesday, 23 December 2026, .*, estimated$/ }));
    expect(await screen.findByRole('button', { name: LINE })).toBeOnTheScreen();
    expect(screen.getAllByLabelText(/^Asr Adhan, 1:4\d PM, Estimate/).length).toBeGreaterThan(0);
    expect(await appStore().getDay(id, '2026-12-23')).toBeNull();
  });

  test('a saved one opens to be read, and its editor is one step further', async () => {
    const id = await start();
    await appStore().saveDays(id, [day('2026-12-22')]);
    const user = await renderApp('/dates');
    await user.press(await screen.findByRole('button', { name: /^Tuesday, 22 December 2026, .*, times saved$/ }));
    expect(await screen.findByLabelText('Asr Adhan, 1:45 PM')).toBeOnTheScreen();
    expect(barTitle()).toBe('Saved times');
    expect(screen.queryByRole('button', { name: /^Asr Adhan/ })).not.toBeOnTheScreen(); // nothing to change by accident
    await user.press(screen.getByRole('button', { name: /^Correct the saved times/ }));
    expect(await screen.findByRole('button', { name: 'Asr Adhan, 1:45 PM' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Date, Tuesday, 22 December 2026' })).toBeOnTheScreen();
  });

  test('one with no times at all goes straight to the editor', async () => {
    await start(unplaced);
    const user = await renderApp('/dates');
    await user.press(await screen.findByRole('button', { name: /^Wednesday, 23 December 2026/ }));
    expect(await screen.findByRole('button', { name: 'Date, Wednesday, 23 December 2026' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Fajr Adhan, Not set' })).toBeOnTheScreen();
  });
});

describe('the Hijri date', () => {
  const choose = async (user: Awaited<ReturnType<typeof renderApp>>, name: RegExp) =>
    user.press(await screen.findByRole('radio', { name }));

  test('stands beside the Gregorian one, and a day can be added or taken away there', async () => {
    const id = await start();
    await appStore().saveDays(id, [day(TODAY)]);
    const user = await renderApp();
    await user.press(await screen.findByRole('button', { name: '16 Rajab 1448 AH' }));
    expect(await screen.findByLabelText('Today will be 16 Rajab 1448 AH')).toBeOnTheScreen();
    expect(screen.queryByText(/^Now set by you/)).not.toBeOnTheScreen();
    await choose(user, /, 13 Rajab 1448 AH$/);
    expect(screen.getByLabelText('Today will be 13 Rajab 1448 AH')).toBeOnTheScreen();
    expect((await appStore().getMasjid(id))?.hijriOffset).toBe(0); // nothing until Save
    await user.press(screen.getByRole('button', { name: 'Save' }));
    await user.press(await screen.findByRole('button', { name: '13 Rajab 1448 AH' }));
    expect((await appStore().getMasjid(id))?.hijriOffset).toBe(-3);

    expect(await screen.findByText(/^Now set by you/)).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Reset to calculated' }));
    await user.press(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('button', { name: '16 Rajab 1448 AH' })).toBeOnTheScreen();
    expect((await appStore().getMasjid(id))?.hijriOffset).toBe(0);
  });

  test('moves on at Maghrib, unless the masjid’s settings say otherwise', async () => {
    const id = await start();
    await appStore().saveDays(id, [day(TODAY)]);
    await appStore().setHijri(id, { offset: 0, advanceAtMaghrib: true });
    jest.mocked(Date.now).mockReturnValue(Date.UTC(2026, 11, 25, 16, 30));
    await renderApp();
    expect(await screen.findByRole('button', { name: '17 Rajab 1448 AH' })).toBeOnTheScreen();
    await act(async () => void (await appStore().setHijri(id, { offset: 0, advanceAtMaghrib: false })));
    expect(await screen.findByRole('button', { name: '16 Rajab 1448 AH' })).toBeOnTheScreen();
  });

  test('every calendar day has it, with the masjid’s offset, and the header opens the same sheet', async () => {
    const id = await start();
    const user = await renderApp('/dates');
    const first = await screen.findByRole('button', { name: /^Thursday, 10 December 2026, 1 Rajab 1448 AH/ });
    expect(within(first).getByText(/^1 Raj$/)).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: /– Rajab 1448$/ }));
    await choose(user, /, 19 Rajab 1448 AH$/);
    await user.press(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('button', { name: /^Monday, 7 December 2026, 1 Rajab 1448 AH/ })).toBeOnTheScreen();
    expect((await appStore().getMasjid(id))?.hijriOffset).toBe(3);
  });

  test('is left out past the end of the table', async () => {
    await start();
    jest.mocked(Date.now).mockReturnValue(Date.UTC(2090, 5, 1, 9));
    await renderApp('/dates');
    expect(await screen.findByRole('button', { name: 'Thursday, 1 June 2090, today, estimated' })).toBeOnTheScreen();
    expect(screen.queryByText(/AH/)).not.toBeOnTheScreen();
  });
});
