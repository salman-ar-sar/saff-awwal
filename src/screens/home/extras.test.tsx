import { screen } from '@testing-library/react-native';

import { appStore, day, details, freshStore, NOW, renderApp, TODAY } from '@/screens/testing';

const mockAnswered = { value: false };
let mockPermission = 'unasked';
jest.mock('@/data/app', () => ({ openAppStore: async () => jest.requireActual('@/screens/testing').appStore() }));
jest.mock('expo-localization', () => jest.requireActual('@/screens/testing').localizationMock());
jest.mock('@/services/reminders-hook', () => ({ useRemindersRunning: () => {}, useReminders: () => ({ phone: { permission: mockPermission, exact: true }, report: null }) }));
jest.mock('@/services/reminders-phone', () => ({ reminders: {}, reminderOffer: { answered: () => mockAnswered.value, answer: () => { mockAnswered.value = true; } } }));

beforeEach(async () => {
  jest.spyOn(Date, 'now').mockReturnValue(NOW);
  [mockAnswered.value, mockPermission] = [false, 'unasked'];
  await freshStore();
});
afterEach(async () => {
  jest.restoreAllMocks();
  await appStore().close();
});

const OFFER = /^Would you like a reminder/;
const start = async (saved: boolean) => {
  const { id } = await appStore().createMasjid(details());
  if (saved) await appStore().saveDays(id, [day(TODAY)]);
  const user = await renderApp();
  await screen.findByRole('button', { name: /Switch masjid/ });
  return user;
};

test('reminders are offered once, after times are saved', async () => {
  const user = await start(true);
  expect(screen.getByText(OFFER)).toBeOnTheScreen();
  await user.press(screen.getByRole('button', { name: 'Not now' }));
  expect(screen.queryByText(OFFER)).not.toBeOnTheScreen();
  expect(mockAnswered.value).toBe(true);
});
test('not before anything is saved, nor once the phone has been asked', async () => {
  await start(false);
  expect(screen.queryByText(OFFER)).not.toBeOnTheScreen();
  mockPermission = 'denied';
  await screen.unmount();
  await start(true);
  expect(screen.queryByText(OFFER)).not.toBeOnTheScreen();
});
