import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';

import { AppOpening } from '.';
import { Opening } from './opening';
import { holdUntil, LEAD, TIMELINE } from './timeline';

let mockImage: object | null = {};
let mockEffect: object | null = {};
jest.mock('react-native-worklets', () => ({ scheduleOnRN: (fn: (...a: unknown[]) => void, ...args: unknown[]) => fn(...args) }));
// Its clock is a plain timer: each animation reports that it finished once its time has passed.
jest.mock('react-native-reanimated', () => {
  const { useState } = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  const value = (v: unknown) => ({ get: () => v, set: () => undefined });
  return {
    __esModule: true, default: { View }, Easing: { linear: null, bezier: () => null }, ReduceMotion: { Never: 'never' },
    useSharedValue: (v: unknown) => useState(() => value(v))[0], useDerivedValue: (fn: () => unknown) => value(fn()), useAnimatedStyle: (fn: () => object) => fn(),
    withTiming: (_to: number, { duration }: { duration: number }, end: (finished: boolean) => void) => setTimeout(() => end(true), duration),
  };
});
jest.mock('@shopify/react-native-skia', () => {
  const { View } = jest.requireActual('react-native');
  return { Canvas: View, Fill: View, Shader: View, ImageShader: () => null, useImage: () => mockImage, Skia: { RuntimeEffect: { Make: () => mockEffect } } };
});

const onShown = jest.fn();
const onDone = jest.fn();
const wait = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
async function open(appReady = true) {
  const view = await render(<Opening {...{ appReady, onShown, onDone }} />);
  await fireEvent(view.root!, 'layout', { nativeEvent: { layout: { width: 390, height: 844 } } });
  await wait(100);
  return view;
}

beforeEach(() => {
  jest.useFakeTimers();
  mockImage = {}; mockEffect = {};
  onShown.mockClear(); onDone.mockClear();
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
  jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockResolvedValue(false);
});
afterEach(() => { jest.useRealTimers(); jest.restoreAllMocks(); });

const button = () => screen.getByTestId('skip-opening', { includeHiddenElements: true });

test('plays to the end, then leaves', async () => {
  await open();
  expect(onShown).toHaveBeenCalledTimes(1);
  expect(onDone).not.toHaveBeenCalled();
  await wait(LEAD.ms + holdUntil(false) - 500);
  expect(onDone).not.toHaveBeenCalled();
  await wait(600); // the clock runs out and the fade starts
  await wait(TIMELINE.fadeFor);
  expect(onDone).toHaveBeenCalled();
});

test('a tap ends it at once', async () => {
  await open();
  await fireEvent.press(button());
  await wait(400);
  expect(onDone).toHaveBeenCalled();
});

test('a tap before the app is ready counts when it is', async () => {
  const view = await open(false);
  await fireEvent.press(button());
  await wait(6000);
  expect(onDone).not.toHaveBeenCalled();
  await view.rerender(<Opening {...{ appReady: true, onShown, onDone }} />);
  await wait(400);
  expect(onDone).toHaveBeenCalled();
});

test('with a screen reader on there is no opening', async () => {
  jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockResolvedValue(true);
  await open();
  expect(onShown).not.toHaveBeenCalled();
  expect(onDone).toHaveBeenCalled();
});

test('a phone that cannot draw it opens the app anyway', async () => {
  mockEffect = null;
  await open();
  expect(onDone).toHaveBeenCalled();
});

test('a picture that never loads holds nobody up for long', async () => {
  mockImage = null;
  await open();
  expect(onDone).not.toHaveBeenCalled();
  await wait(1500);
  expect(onDone).toHaveBeenCalled();
  expect(onShown).not.toHaveBeenCalled();
});

test('if it breaks, the app opens without it', async () => {
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockImplementation(() => { throw new Error('broken'); });
  await render(<AppOpening {...{ appReady: true, onShown, onDone }} />);
  await wait(100);
  expect(onDone).toHaveBeenCalled();
  expect(onShown).not.toHaveBeenCalled();
});
