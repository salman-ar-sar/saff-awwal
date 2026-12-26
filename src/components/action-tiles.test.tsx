import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet, View } from 'react-native';

import { LocaleProvider } from '@/i18n';
import { appStore, freshStore, phoneScreen } from '@/screens/testing';

import { ActionTiles } from './action-tiles';

jest.mock('expo-localization', () => jest.requireActual('@/screens/testing').localizationMock());

const onPress = [jest.fn(), jest.fn(), jest.fn()];
const tiles = [
  { icon: 'camera', label: 'Scan the board', onPress: onPress[0]! },
  { icon: 'copy', label: 'Copy a day', onPress: onPress[1]! },
  { icon: 'dates', label: 'Whole month', onPress: onPress[2]! },
] as const;
beforeEach(async () => {
  await freshStore();
  jest.clearAllMocks();
});
afterEach(async () => void (await appStore().close()));
const show = async (props: Partial<Parameters<typeof ActionTiles>[0]> = {}) => {
  const settings = await appStore().settings();
  await render(<LocaleProvider settings={settings}><View testID="around"><ActionTiles tiles={tiles} {...props} /></View></LocaleProvider>);
};
const direction = () => StyleSheet.flatten((screen.getByTestId('around').children[0] as ReturnType<typeof screen.getByTestId>).props.style).flexDirection;

test('each tile is a button of its own, named by its words alone', async () => {
  await show();
  expect(screen.getAllByRole('button').map((b) => b.props.accessibilityLabel)).toEqual(['Scan the board', 'Copy a day', 'Whole month']);
  expect(screen.queryAllByRole('image')).toHaveLength(0);
  await fireEvent.press(screen.getByRole('button', { name: 'Copy a day' }));
  expect(onPress.map((f) => f.mock.calls.length)).toEqual([0, 1, 0]);
});

test('disabled, none can be pressed', async () => {
  await show({ disabled: true });
  for (const tile of screen.getAllByRole('button')) {
    expect(tile).toBeDisabled();
    await fireEvent.press(tile);
  }
  for (const f of onPress) expect(f).not.toHaveBeenCalled();
});

test('they stand side by side, and one above the other at double text size', async () => {
  await show();
  expect(direction()).toBe('row');
  await screen.unmount();
  phoneScreen({ fontScale: 2 });
  await show();
  expect(direction()).toBe('column');
});
