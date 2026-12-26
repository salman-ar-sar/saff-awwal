import { fireEvent, screen } from '@testing-library/react-native';

import { FakePort } from '@/core/alerts/testing';

import { appStore, day, details, freshStore, NOW, renderApp, TODAY } from '../testing';

// What only Android shows, in Arabic, so both are gone through once.
jest.mock('react-native/Libraries/Utilities/Platform', () => {
  const actual = jest.requireActual('react-native/Libraries/Utilities/Platform');
  const real = actual.default ?? actual;
  const android = Object.create(real, {
    OS: { value: 'android' }, Version: { value: 36 }, isTV: { value: false },
    select: { value: (spec: Record<string, unknown>) => ('android' in spec ? spec.android : 'native' in spec ? spec.native : spec.default) },
  });
  return { __esModule: true, default: android };
});
let mockPort: FakePort;
jest.mock('@/data/app', () => ({ openAppStore: async () => jest.requireActual('../testing').appStore() }));
jest.mock('expo-localization', () => jest.requireActual('../testing').localizationMock());
jest.mock('@/alerts/taps', () => ({ useAlertTaps: () => undefined }));
jest.mock('@/alerts/port', () => ({ ALERT_CAP: 200, createAlertPort: () => mockPort, rearm: async () => undefined }));

let id = '';
beforeEach(async () => {
  jest.spyOn(Date, 'now').mockReturnValue(NOW);
  const port = new FakePort(200);
  mockPort = Object.assign(port, { list: async () => [...port.held.values()], tidy: async () => undefined });
  await freshStore();
  await appStore().updateSettings({ language: 'ar', timeFormat: '12h' });
  id = (await appStore().createMasjid(details())).id;
  await appStore().saveDays(id, [day(TODAY)]);
});
afterEach(async () => {
  jest.restoreAllMocks();
  await appStore().close();
});

test('vibration can be set, and the example is in Arabic', async () => {
  await renderApp('/reminders');
  await fireEvent.press(await screen.findByRole('button', { name: /^أذان العصر: صوت الأذان، جرس هادئ، مع اهتزاز$/ }));
  expect(await screen.findByText('أذان العصر، 1:45 م')).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole('switch', { name: 'اهتزاز', checked: true }));
  expect(await screen.findByRole('switch', { name: 'اهتزاز', checked: false })).toBeOnTheScreen();
  expect(screen.queryAllByText(/[A-Za-z]{3,}/)).toEqual([]);
});

test('the check screen has battery advice and the exact alarm state', async () => {
  mockPort.capability = async () => ({ permission: 'granted', exact: false });
  await renderApp('/reminders/check');
  expect(await screen.findByText('إذا لم تصلك التنبيهات')).toBeOnTheScreen();
  expect(await screen.findByText('المنبهات الدقيقة')).toBeOnTheScreen();
  expect(screen.getByText('قد تتأخر التنبيهات')).toBeOnTheScreen();
  expect(screen.queryAllByText(/[A-Za-z]{3,}/)).toEqual([]);
});
