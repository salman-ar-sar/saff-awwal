import { fireEvent, render, screen } from '@testing-library/react-native';

import type { ReactElement } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { SchemaTooNewError } from '@/data/errors';

import { AppRoot } from './app-root';

jest.mock('expo-localization', () => jest.requireActual('../screens/testing').localizationMock());

const frame = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, right: 0, bottom: 0, left: 0 } };
const show = (app: ReactElement) => render(<SafeAreaProvider initialMetrics={frame}>{app}</SafeAreaProvider>);

test('data from a newer app asks for an update and offers no retry', async () => {
  const onReady = jest.fn();
  await show(<AppRoot open={() => Promise.reject(new SchemaTooNewError(99, 1))} onReady={onReady}>{null}</AppRoot>);
  expect(await screen.findByText('Update the app to open your saved times')).toBeOnTheScreen();
  expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeOnTheScreen();
  expect(onReady).toHaveBeenCalled();
});

test('any other failure can still be tried again', async () => {
  const open = jest.fn(() => Promise.reject(new Error('disk')));
  await show(<AppRoot open={open}>{null}</AppRoot>);
  await fireEvent.press(await screen.findByRole('button', { name: 'Try again' }));
  expect(await screen.findByText('Could not open your saved times')).toBeOnTheScreen();
  expect(open).toHaveBeenCalledTimes(2);
});
