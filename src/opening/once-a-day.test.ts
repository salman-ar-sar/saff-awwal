import { openingPlayed, shouldPlayOpening } from './once-a-day';

let mockSaved: string | null = null;
let mockBroken = false;
let mockResponse: object | null = null;
let mockLink: string | null = null;
jest.mock('expo-notifications', () => ({ getLastNotificationResponse: () => mockResponse }));
jest.mock('expo-linking', () => ({ getLinkingURL: () => mockLink }));
jest.mock('expo-file-system', () => ({
  Paths: { cache: 'cache' },
  File: class {
    get exists() { if (mockBroken) throw new Error('disk'); return mockSaved !== null; }
    textSync() { return mockSaved; }
    write(text: string) { if (mockBroken) throw new Error('disk'); mockSaved = text; }
  },
}));

beforeEach(() => {
  mockSaved = null; mockBroken = false; mockResponse = null; mockLink = null;
  jest.useFakeTimers({ now: new Date(2026, 11, 26, 5, 0) });
});
afterEach(() => jest.useRealTimers());

test('plays once a day, by the phone\'s own date', () => {
  expect(shouldPlayOpening()).toBe(true);
  openingPlayed();
  expect(shouldPlayOpening()).toBe(false);
  jest.setSystemTime(new Date(2026, 11, 26, 23, 59));
  expect(shouldPlayOpening()).toBe(false);
  jest.setSystemTime(new Date(2026, 11, 27, 0, 1));
  expect(shouldPlayOpening()).toBe(true);
});

test('never after a tap on a reminder, a widget or a link, and that day\'s opening is still to come', () => {
  mockResponse = {};
  expect(shouldPlayOpening()).toBe(false);
  mockResponse = null;
  mockLink = 'saffawwal:///';
  expect(shouldPlayOpening()).toBe(false);
  mockLink = null;
  expect(shouldPlayOpening()).toBe(true);
});

test('a storage fault opens the app without it', () => {
  mockBroken = true;
  expect(shouldPlayOpening()).toBe(false);
  expect(openingPlayed).not.toThrow();
});
