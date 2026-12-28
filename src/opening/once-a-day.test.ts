import { openingPlayed, openingWhen, setOpeningWhen, shouldPlayOpening, whenReminderTapped } from './once-a-day';

let mockFiles: Record<string, string> = {};
let mockBroken = false;
let mockResponse: object | null = null;
let mockLink: string | null = null;
let mockStartedByTap = false;
const mockTaps = new Set<() => void>();
jest.mock('expo-notifications', () => ({
  getLastNotificationResponse: () => mockResponse,
  addNotificationResponseReceivedListener: (heard: () => void) => {
    mockTaps.add(heard);
    return { remove: () => mockTaps.delete(heard) };
  },
}));
jest.mock('@/alerts/native', () => ({ clockChanges: { openedFromReminder: () => mockStartedByTap } }));
jest.mock('expo-linking', () => ({ getLinkingURL: () => mockLink }));
jest.mock('expo-file-system', () => ({
  Paths: { cache: 'cache', document: 'document' },
  File: class {
    path: string;
    constructor(...parts: string[]) { this.path = parts.join('/'); }
    get exists() { if (mockBroken) throw new Error('disk'); return this.path in mockFiles; }
    textSync() { return mockFiles[this.path]; }
    writeSync(text: string) { if (mockBroken) throw new Error('disk'); mockFiles[this.path] = text; }
  },
}));

beforeEach(() => {
  mockFiles = {}; mockBroken = false; mockResponse = null; mockLink = null; mockStartedByTap = false;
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

test('nor when the phone has not yet reported the tap that started the app', () => {
  setOpeningWhen('always');
  mockStartedByTap = true;
  expect(shouldPlayOpening()).toBe(false);
});

test('a tap reported only once the opening has begun ends it', () => {
  const leave = jest.fn();
  const stop = whenReminderTapped(leave);
  mockTaps.forEach((tap) => tap());
  expect(leave).toHaveBeenCalledTimes(1);
  stop();
  expect(mockTaps.size).toBe(0);
});

test('on every start, if the user chose that, but still not after a reminder', () => {
  expect(openingWhen()).toBe('daily');
  setOpeningWhen('always');
  expect(openingWhen()).toBe('always');
  openingPlayed();
  expect(shouldPlayOpening()).toBe(true);
  mockResponse = {};
  expect(shouldPlayOpening()).toBe(false);
  mockResponse = null;
  setOpeningWhen('daily');
  expect(shouldPlayOpening()).toBe(false);
});

test('a storage fault opens the app without it', () => {
  mockBroken = true;
  expect(shouldPlayOpening()).toBe(false);
  expect(openingPlayed).not.toThrow();
  expect(openingWhen()).toBe('daily');
  expect(() => setOpeningWhen('always')).toThrow(); // the settings screen says so
});
