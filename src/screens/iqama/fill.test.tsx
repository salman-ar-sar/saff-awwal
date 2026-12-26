import { screen, waitFor } from '@testing-library/react-native';

import { zone } from '@/core/zone';
import { appStore, day, details, freshStore, NOW, renderApp, TODAY } from '@/screens/testing';

jest.mock('@/data/app', () => ({ openAppStore: async () => jest.requireActual('@/screens/testing').appStore() }));
jest.mock('expo-localization', () => jest.requireActual('@/screens/testing').localizationMock());
jest.mock('expo-location', () => ({ LocationAccuracy: { Balanced: 3 } }));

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

const on = (days: number) => zone.addDays(TODAY, days);
const bare = (days: number, over = {}) => day(on(days), { iqama: {}, ...over });

test('a month saved without Iqamas gets them in one go, marked, from today on, and nothing else changes', async () => {
  const guess = day(on(3)).adhan;
  await appStore().saveDays(id, [
    bare(-1), day(on(0), { iqama: { dhuhr: 765, asr: 840 } }), bare(1, { iqama: { dhuhr: 750 } }), bare(2),
    bare(3, { adhan: { ...guess, asr: guess.asr + 1 }, estimatedAdhans: ['dhuhr'] }),
  ]);
  const user = await renderApp('/dates');
  await user.press(await screen.findByRole('button', { name: /^Iqama is missing on 3 days/ }));
  expect(await screen.findByText('Asr: 15 min after the Adhan')).toBeOnTheScreen();
  expect((await appStore().getDay(id, on(2)))!.iqama).toEqual({}); // reading it saves nothing
  await user.press(screen.getByRole('button', { name: 'Confirm Iqama for all 3 days' }));
  await waitFor(() => expect(screen.queryByText(/^Iqama is missing/)).not.toBeOnTheScreen());

  const read = async (n: number) => (await appStore().getDay(id, on(n)))!;
  expect((await read(-1)).iqama).toEqual({});
  expect(await read(1)).toMatchObject({ iqama: { dhuhr: 750, asr: 840 }, fromEstimate: ['asrIqama'], source: 'manual' });
  // The nearest saved gap is used.
  expect(await read(2)).toMatchObject({ iqama: { dhuhr: 750, asr: 840 }, adhan: bare(2).adhan });
  // Dhuhr on that day is the app's own guess, so no Iqama is hung on it.
  expect((await read(3)).iqama).toEqual({ asr: 841 });
});

test('it is not offered for one day, or where no Iqama was ever saved', async () => {
  await appStore().saveDays(id, [bare(1), bare(2)]);
  await renderApp('/dates');
  await screen.findByRole('button', { name: '2 saved dates in December' });
  expect(screen.queryByText(/^Iqama is missing/)).not.toBeOnTheScreen();
});
