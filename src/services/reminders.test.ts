import { AppState, type AppStateStatus } from 'react-native';

import type { AlertReport } from '@/alerts/refresh';
import { FakePort } from '@/core/alerts/testing';
import type { AlertKind } from '@/core/types';
import { day, details } from '@/data/testSupport';
import { createTestStore, type TestStore } from '@/data/testing';
import type { Language } from '@/i18n/types';

import { createReminders, forReminders, type RemindersDeps } from './reminders';

/** Thursday 24 December 2026, 05:30 in Kolkata. */
const START = Date.UTC(2026, 11, 24);

class PhonePort extends FakePort {
  tests: [string, boolean][] = [];
  list = async () => [...this.held.values()].map(({ id, hash, fireAt, title, body }) => ({ id, hash, fireAt, title, body }));
  test = async (key: string, vibrate: boolean) => void this.tests.push([key, vibrate]);
  tidy = jest.fn(async () => {});
}

let store: TestStore;
let port: PhonePort;
let id: string;
let stop = () => {};
let front: (next: AppStateStatus) => void;
let clock: number;
let consent: boolean;
let saved: AlertReport | null;
let rearm: jest.Mock;

const make = (over: Partial<RemindersDeps> = {}) => createReminders({
  now: () => clock, cap: 64, createPort: () => port, checkSounds: async (s) => s, rearm: async () => void rearm(), askPermission: async () => {
    port.permission = 'granted';
    return true;
  },
  language: (s): Language => (s === 'ar' ? 'ar' : 'en'), uses24h: () => false,
  consent: { given: () => consent, give: () => { consent = true; } },
  saved: { read: () => saved, write: (r) => { saved = r; } }, ...over,
});
const settle = (ms = 1100) => jest.advanceTimersByTimeAsync(ms);
const begin = async (reminders = make()) => {
  stop = reminders.start(store);
  await settle(10);
  return reminders;
};
const ids = () => [...port.held.keys()];
const bodies = () => [...port.held.values()].map((a) => a.body);
const set = async (alert: AlertKind, over: object) => {
  const pref = (await store.alertPrefs(id)).find((p) => p.alert === alert)!;
  await store.setAlertPref(id, { ...pref, ...over });
};

beforeEach(async () => {
  jest.useFakeTimers();
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_, listener) => {
    front = listener as typeof front;
    return { remove: jest.fn() } as never;
  });
  clock = START;
  consent = true;
  saved = null;
  rearm = jest.fn();
  port = new PhonePort();
  store = await createTestStore({ now: () => clock });
  id = (await store.createMasjid(details())).id;
  await store.saveDays(id, [day('2026-12-24', { iqama: { dhuhr: 765 } })]);
});
afterEach(async () => {
  stop();
  await settle(10);
  await store.close();
  jest.restoreAllMocks();
  jest.useRealTimers();
});

test('at the start alarms are armed first, then the five Adhans of a week are set', async () => {
  rearm.mockImplementation(() => port.log.push('rearm'));
  const reminders = await begin();
  expect(port.log[0]).toBe('rearm');
  expect(ids().filter((a) => !a.endsWith('.adhan'))).toEqual([`${id}|openApp`]);
  expect(port.held.size).toBe(35);
  expect(reminders.state()).toMatchObject({ phone: { permission: 'granted' }, report: { status: 'ok', held: 35 } });
  expect(saved).toEqual(reminders.state().report);
});

test('a refresh does not cause another', async () => {
  await begin();
  const alertPrefs = jest.spyOn(store, 'alertPrefs');
  port.failCancel = () => true; // writes to the store as well
  await set('isha.adhan', { enabled: false });
  await settle();
  const runs = alertPrefs.mock.calls.length;
  await settle(60_000);
  expect(alertPrefs).toHaveBeenCalledTimes(runs);
  expect(await store.scheduledAlerts()).toHaveLength(7);
});

test('a burst of changes becomes one refresh, with the last choice', async () => {
  await begin();
  const list = jest.spyOn(port, 'list');
  await set('dhuhr.iqama', { enabled: true, leadMin: 5 });
  await settle(500);
  await set('dhuhr.iqama', { leadMin: 10 });
  await settle(900);
  expect(list).not.toHaveBeenCalled();
  await settle(200);
  expect(list).toHaveBeenCalledTimes(1);
  expect(bodies()).toContain('10 min to Dhuhr Iqama at 12:45 PM');
});

test('what could not be cancelled is remembered and tried again', async () => {
  const first = await begin();
  port.failCancel = (a) => a.endsWith('isha.adhan');
  await set('isha.adhan', { enabled: false });
  await settle();
  expect(first.state().report!.stuck).toHaveLength(7);
  stop();
  port.failCancel = () => false;
  await begin(); // the app was closed in between
  expect(ids().some((a) => a.endsWith('isha.adhan'))).toBe(false);
  expect(await store.scheduledAlerts()).toEqual([]);
});

test('switching masjid, then deleting it, then the last one', async () => {
  const reminders = await begin();
  const other = (await store.createMasjid(details({ name: 'Other' }))).id;
  await store.setActive(other);
  await settle();
  expect(ids().every((a) => a.startsWith(`${other}|`))).toBe(true);
  await store.deleteMasjid(other, id);
  await settle();
  expect(ids().every((a) => a.startsWith(`${id}|`)) && port.held.size > 0).toBe(true);
  await store.deleteMasjid(id, null);
  await settle();
  expect(port.held.size).toBe(0);
  await reminders.now();
  expect(reminders.state().report).toBeNull();
});

test('when a masjid’s times cannot be worked out, the old masjid still goes quiet and its own alerts stay', async () => {
  const reminders = await begin();
  const other = (await store.createMasjid(details())).id;
  await store.setActive(other);
  const facts = jest.spyOn(store, 'facts').mockRejectedValue(new Error('bad facts'));
  await settle();
  expect(port.held.size).toBe(0);
  expect(reminders.state().report).toMatchObject({ status: 'unavailable', error: 'bad facts' });
  facts.mockRestore();
  await reminders.now();
  jest.spyOn(store, 'facts').mockRejectedValue(new Error('again'));
  const before = ids();
  await reminders.now();
  expect(ids()).toEqual(before);
});

test('denied, or everything off, costs no work', async () => {
  port.permission = 'denied';
  const facts = jest.spyOn(store, 'facts');
  const reminders = await begin();
  expect(reminders.state()).toEqual({ phone: { permission: 'denied', exact: true }, report: null });
  port.permission = 'granted';
  for (const p of await store.alertPrefs(id)) await store.setAlertPref(id, { ...p, enabled: false });
  await settle();
  expect(facts).not.toHaveBeenCalled();
  expect(port.log).toEqual([]);
});

test('turning the last reminder off removes what was set', async () => {
  await begin();
  for (const p of await store.alertPrefs(id)) await store.setAlertPref(id, { ...p, enabled: false });
  await settle();
  expect(port.held.size).toBe(0);
});

test('where the phone never asks, nothing is set until the user has turned reminders on', async () => {
  consent = false;
  const reminders = await begin();
  expect(reminders.state().phone!.permission).toBe('unasked');
  expect(port.held.size).toBe(0);
  await reminders.turnOn();
  expect(port.held.size).toBe(35);
});

test('coming to the front refreshes at once; leaving does not lose a waiting change', async () => {
  const reminders = await begin();
  const report = reminders.state().report!;
  clock += 2 * 86_400_000;
  front('active');
  await settle(10);
  expect(reminders.state().report!.coverageEnds).toBeGreaterThan(report.coverageEnds!);
  await set('dhuhr.iqama', { enabled: true });
  front('background');
  await settle(10);
  expect(ids().some((a) => a.endsWith('dhuhr.iqama'))).toBe(true);
});

test('the words follow the language and the clock', async () => {
  await begin();
  await store.updateSettings({ timeFormat: '24h' });
  await settle();
  expect(bodies()).toContain('Isha Adhan, 20:10');
  await store.updateSettings({ language: 'ar' });
  await settle();
  expect(bodies()).toContain('أذان العشاء، 20:10');
});

test('restoring a backup refreshes', async () => {
  await begin();
  const backup = await store.exportBackup();
  await store.deleteMasjid(id, null);
  await settle();
  expect(port.held.size).toBe(0);
  expect(await store.restoreBackup(backup)).toMatchObject({ ok: true });
  await settle();
  expect(port.held.size).toBe(35);
});

test('without a screen it opens the saved times itself, and says when it failed', async () => {
  const reminders = make();
  const open = jest.fn(async () => store);
  await reminders.topUp(open);
  expect(open).toHaveBeenCalledTimes(1);
  expect(rearm).toHaveBeenCalledTimes(1);
  expect(port.held.size).toBe(35);
  port.list = async () => { throw new Error('dead'); };
  await expect(reminders.topUp(open)).rejects.toThrow('dead');
});

test('nothing it does can throw into the app', async () => {
  port.list = async () => { throw new Error('dead'); };
  const reminders = await begin(make({ rearm: async () => { throw new Error('no'); }, askPermission: async () => { throw new Error('no'); } }));
  expect(reminders.state().report).toMatchObject({ status: 'unavailable', error: 'dead' });
  await expect(reminders.turnOn()).resolves.toBe(false);
  await expect(reminders.now()).resolves.toBeUndefined();
});

test('the Fajr Adhan has its own recording', async () => {
  await set('fajr.adhan', { soundKey: 'adhan' });
  await set('asr.adhan', { soundKey: 'adhan' });
  const reminders = await begin();
  expect(reminders.state().report!.soundIssues.map((s) => s.key).sort()).toEqual(['adhan', 'adhanFajr']);
});

test('Ramadan times shown all year do not ring all year', async () => {
  await store.updateSettings({ ramadanPreview: true });
  await set('suhoor', { enabled: true });
  await begin();
  expect(ids().some((a) => a.endsWith('suhoor'))).toBe(false);
  const at = { at: 1 } as never;
  const ramadan = { suhoorEnds: at, iftar: at, taraweeh: at };
  const kept = (...days: [month: number, day: number][]) => forReminders(days.map(([month, day]) => ({ hijri: { year: 1448, month, day }, ramadan }) as never))
    .map((d) => Object.entries(d.ramadan!).filter(([, time]) => time).map(([name]) => name).join());
  expect(kept([8, 28], [8, 29], [9, 1])).toEqual(['', 'taraweeh', 'suhoorEnds,iftar']);
  expect(kept([9, 28], [9, 29], [10, 1], [10, 2])).toEqual(['suhoorEnds,iftar,taraweeh', 'suhoorEnds,iftar', '', '']);
});

test('a test alert plays once and the phone is filled again after it', async () => {
  const reminders = await begin();
  await reminders.test('silent', false);
  expect(port.tests).toEqual([['silent', false]]);
  const list = jest.spyOn(port, 'list');
  await settle(6100);
  expect(list).toHaveBeenCalled();
});
