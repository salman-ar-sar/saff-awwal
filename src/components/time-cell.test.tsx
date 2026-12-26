import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { LocaleProvider } from '@/i18n';
import { appStore, freshStore } from '@/screens/testing';
import { type } from '@/theme';

import { Figures } from './time-cell';

jest.mock('expo-localization', () => jest.requireActual('@/screens/testing').localizationMock());

test.each(['field', 'time', 'timeStrong'] as const)('%s times have room in the widest system font and are never held to it', async (variant) => {
  const settings = await (await freshStore()).settings();
  await render(<LocaleProvider settings={settings}><Figures value={769} variant={variant} tone="default" /></LocaleProvider>);
  const box = StyleSheet.flatten(screen.getByTestId('figures').props.style);
  // "12:49" was cut to "12:…" on iPhone, where bold digits need 2.91 times the font size.
  expect(box.minWidth).toBeGreaterThanOrEqual(type[variant].fontSize * 2.91);
  expect(box.width).toBeUndefined();
  await appStore().close();
});
