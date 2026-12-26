import { day, details } from '@/data/testSupport';
import { createTestStore, type TestStore } from '@/data/testing';

let mockStore: TestStore;
const mockTasks = new Map<string, () => Promise<unknown>>();
const mockSchedule = jest.fn(async (request: { identifier: string }) => request.identifier);

// The phone runs this without a screen: the task may not lean on the router or the store's React side.
jest.mock('expo-router', () => { throw new Error('the router was loaded'); });
jest.mock('@/hooks/store-provider', () => { throw new Error('a screen was loaded'); });
jest.mock('@/data/app', () => ({ openAppStore: async () => mockStore }));
jest.mock('expo-task-manager', () => ({ defineTask: (name: string, run: () => Promise<unknown>) => mockTasks.set(name, run) }));
jest.mock('expo-notifications', () => ({
  SchedulableTriggerInputTypes: { DATE: 'date' }, AndroidImportance: {}, AndroidAudioUsage: {}, AndroidAudioContentType: {},
  setNotificationHandler: jest.fn(), setNotificationCategoryAsync: async () => undefined,
  getPermissionsAsync: async () => ({ granted: true }), getAllScheduledNotificationsAsync: async () => [],
  scheduleNotificationAsync: (r: { identifier: string }) => mockSchedule(r),
}));

test('the background task sets the coming days with no screen loaded, and reports a failure', async () => {
  jest.requireActual('./reminders-task');
  const [run] = [...mockTasks.values()];
  mockStore = await createTestStore();
  const { id } = await mockStore.createMasjid(details());
  await mockStore.saveDays(id, [day('2026-12-24')]);
  expect(await run!()).toBe(1);
  expect(mockSchedule.mock.calls.length).toBeGreaterThan(30);
  await mockStore.close();
  expect(await run!()).toBe(2);
});
