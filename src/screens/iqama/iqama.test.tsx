import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import { appStore, day, details, freshStore, NOW, renderApp, TODAY, typeDigits } from '@/screens/testing';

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

const start = async () => (await appStore().createMasjid(details())).id;
const rules = async (id: string) => (await appStore().facts(id)).iqamaRules;

test.each([['/settings', null], ['/masjids', 'More for Masjid Noor']])('opens from %s', async (url, menu) => {
  await start();
  const user = await renderApp(url);
  if (menu) await user.press(await screen.findByRole('button', { name: menu }));
  await user.press(await screen.findByRole('button', { name: /^Iqama rules/ }));
  expect(await screen.findByText(/^How the app works out an Iqama that Masjid Noor has not given/)).toBeOnTheScreen();
});

test('a fixed gap, checked before it is saved, moves the estimates and no saved date', async () => {
  const id = await start();
  await appStore().saveDays(id, [day('2026-12-22')]);
  const user = await renderApp(`/masjid/${id}/iqama`);
  await user.press(await screen.findByRole('button', { name: 'Dhuhr, Same gap as last saved, 40 min' }));
  await user.press(await screen.findByRole('radio', { name: /^Fixed gap/ }));
  await fireEvent.changeText(await screen.findByLabelText(/^Minutes after the Adhan/), '200');
  await user.press(screen.getByRole('button', { name: 'Save gap' }));
  expect(await screen.findByText('Enter whole minutes from 0 to 90.')).toBeOnTheScreen();
  expect(await rules(id)).toEqual({});
  await fireEvent.changeText(screen.getByLabelText(/^Minutes after the Adhan/), '20');
  await user.press(screen.getByRole('button', { name: 'Save gap' }));
  expect(await screen.findByRole('button', { name: 'Dhuhr, 20 minutes after Adhan' })).toBeOnTheScreen();
  expect((await rules(id)).dhuhr).toMatchObject({ kind: 'gap', minutes: 20 });
  expect((await appStore().getDay(id, '2026-12-22'))?.iqama.dhuhr).toBe(765);

  await user.press(screen.getByRole('button', { name: 'Dhuhr, 20 minutes after Adhan' }));
  await user.press(await screen.findByRole('radio', { name: /^Same gap as last saved/ }));
  expect(await screen.findByRole('button', { name: 'Dhuhr, Same gap as last saved, 40 min' })).toBeOnTheScreen();
});

test('a fixed time is typed on the pad, and one before the Adhan is pointed out', async () => {
  const id = await start();
  await appStore().saveDays(id, [day('2026-12-22')]);
  const user = await renderApp(`/masjid/${id}/iqama`);
  await user.press(await screen.findByRole('button', { name: /^Isha, / }));
  await user.press(await screen.findByRole('radio', { name: /^Fixed time/ }));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Done' })).toBeOnTheScreen());
  await typeDigits('500');
  await fireEvent.press(screen.getByRole('radio', { name: 'PM' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Done' }));
  expect(await screen.findByRole('button', { name: 'Isha, Always at 5:00 PM' })).toBeOnTheScreen();
  expect(screen.getByText(/^This is before today’s Adhan at 5:\d\d PM/)).toBeOnTheScreen();
  expect((await rules(id)).isha).toMatchObject({ kind: 'fixed', at: 1020 });
});

test('Friday’s Khutbah has no gap to choose', async () => {
  const id = await start();
  const user = await renderApp(`/masjid/${id}/iqama`);
  await user.press(await screen.findByRole('button', { name: /Khutbah, Same time as last saved$/ }));
  expect(await screen.findByRole('radio', { name: /^Fixed time/ })).toBeOnTheScreen();
  expect(screen.queryByRole('radio', { name: /^Fixed gap/ })).not.toBeOnTheScreen();
});

test('each rule says what it comes to today, whatever was changed for this day only', async () => {
  const id = await start();
  await appStore().saveDays(id, [day(TODAY, { iqama: { dhuhr: 765 }, khutbah: 780 })]);
  await appStore().setOverrides(id, TODAY, { dhuhrIqama: 790, khutbah: 800 });
  await renderApp(`/masjid/${id}/iqama`);
  expect(await screen.findByRole('button', { name: 'Dhuhr, Same gap as last saved, 40 min' })).toBeOnTheScreen();
  expect(screen.getByRole('button', { name: /Khutbah, Same time as last saved, 1:00 PM$/ })).toBeOnTheScreen();
  // Nothing saved to go by, so no number.
  expect(screen.getByRole('button', { name: 'Asr, Same gap as last saved' })).toBeOnTheScreen();
});

describe('an Iqama that looks fixed', () => {
  /** Isha at 8:30 PM each time, while its Adhan moves. */
  const seed = async () => {
    const id = await start();
    const adhan = day(TODAY).adhan;
    await appStore().saveDays(id, [['2026-11-20', 1080], ['2026-12-01', 1072], ['2026-12-20', 1060]].map(([date, isha]) =>
      day(date as string, { adhan: { ...adhan, isha: isha as number }, iqama: { isha: 1230 } })));
    return id;
  };
  const question = 'Isha Iqama has been 8:30 PM on 3 saved dates. Use 8:30 PM every day?';

  test('is asked about on Home and becomes the rule only when accepted', async () => {
    const id = await seed();
    const user = await renderApp();
    expect(await screen.findByText(question)).toBeOnTheScreen();
    expect(await rules(id)).toEqual({});
    await user.press(screen.getByRole('button', { name: 'Use 8:30 PM' }));
    await waitFor(() => expect(screen.queryByText(question)).not.toBeOnTheScreen());
    expect((await rules(id)).isha).toMatchObject({ kind: 'fixed', at: 1230 });
    expect(screen.getByLabelText(/^Isha Iqama, 8:30 PM, Estimate/)).toBeOnTheScreen();
  });

  test('once turned down it is not asked about again, there or on its own screen', async () => {
    const id = await seed();
    const user = await renderApp(`/masjid/${id}/iqama`);
    expect(await screen.findByText(question)).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'No, thanks' }));
    await waitFor(() => expect(screen.queryByText(question)).not.toBeOnTheScreen());
    expect((await rules(id)).isha?.kind).not.toBe('fixed');
    expect((await appStore().facts(id)).iqamaRules.isha?.suggestionDismissedAt).toBeTruthy();
  });
});
