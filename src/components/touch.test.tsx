/** Android only: iOS presses have no view around them. */
import { render, screen } from '@testing-library/react-native';
import { Platform, StyleSheet, Text } from 'react-native';

jest.replaceProperty(Platform, 'OS', 'android');
// eslint-disable-next-line @typescript-eslint/no-require-imports -- loaded once the platform is set
const { Touch } = require('./touch') as typeof import('./touch');

const growth = (label: string) => StyleSheet.flatten(screen.getByLabelText(label).props.style).flexGrow;

test('a press area grows only inside a frame with a size of its own', async () => {
  await render(
    <>
      <Touch accessibilityLabel="hugs" frame={{ borderRadius: 8 }}><Text>a</Text></Touch>
      <Touch accessibilityLabel="bare"><Text>a</Text></Touch>
      <Touch accessibilityLabel="fixed" frame={{ width: 48, height: 48 }}><Text>a</Text></Touch>
      <Touch accessibilityLabel="least" frame={[{ minHeight: 56 }, { borderRadius: 8 }]}><Text>a</Text></Touch>
      <Touch accessibilityLabel="shares" frame={{ flex: 1 }}><Text>a</Text></Touch>
    </>,
  );
  // In a frame that hugs its contents, growing made the masjid's name on Home as tall as the page.
  expect(growth('hugs')).toBeUndefined();
  expect(growth('bare')).toBeUndefined();
  expect(growth('fixed')).toBe(1);
  // Nor in one with only a least height: with large text the Hijri month grew and pushed the calendar off the page.
  expect(growth('least')).toBeUndefined();
  expect(screen.getByLabelText('least')).toHaveStyle({ minHeight: 56 });
  expect(growth('shares')).toBe(1);
});
