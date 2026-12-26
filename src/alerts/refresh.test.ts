import { FakePort, prefs, week } from '@/core/alerts/testing';
import { zone } from '@/core/zone';

import { alertRefresher, refreshAlerts, type RefreshInput } from './refresh';

const start = '2026-12-21';
const midnight = zone.toInstant(start, 0, 'Europe/London');
const input = (port: FakePort, over: Partial<RefreshInput> = {}): RefreshInput => ({
  masjidId: 'm1', days: week(start, 9, { id: over.masjidId ?? 'm1', ramadan: true }), prefs: prefs(), now: midnight,
  words: (a) => ({ title: a.kind, body: String(a.event?.at) }), sounds: [], stuck: [], port, cap: 64, ...over,
});

test('fills the phone, then does nothing until something changes', async () => {
  const port = new FakePort();
  expect(await refreshAlerts(input(port))).toMatchObject({ status: 'ok', planned: 64, added: 64, held: 64, dropped: 28, failures: [], stuck: [] });
  port.log = [];
  expect(await refreshAlerts(input(port, { now: midnight + 60_000 }))).toMatchObject({ status: 'ok', added: 0, replaced: 0, cancelled: 0, held: 64 });
  expect(port.log).toEqual([]);
});

test('later that day, the used slots go to the next days and "open the app" moves on', async () => {
  const port = new FakePort();
  const first = await refreshAlerts(input(port));
  const now = zone.toInstant(start, 13 * 60, 'Europe/London');
  for (const [id, a] of port.held) if (a.fireAt <= now) port.held.delete(id);
  const rung = 64 - port.held.size;
  const later = await refreshAlerts(input(port, { now }));
  expect(later).toMatchObject({ status: 'ok', added: rung, replaced: 1, cancelled: 0, held: 64 });
  expect(later.coverageEnds).toBeGreaterThan(first.coverageEnds!);
});

test('a masjid switch with cancels that fail plans again for the slots left, and recovers', async () => {
  const port = new FakePort();
  await refreshAlerts(input(port));
  port.failCancel = (id) => id.endsWith('isha.adhan');
  const report = await refreshAlerts(input(port, { masjidId: 'm2' }));
  expect(report).toMatchObject({ status: 'partial', planned: 59, held: 64 });
  expect(report.stuck).toHaveLength(5);
  expect(port.held.has('m2|openApp')).toBe(true);
  expect(port.most).toBe(64);

  port.failCancel = () => false;
  expect(await refreshAlerts(input(port, { masjidId: 'm2', stuck: report.stuck }))).toMatchObject({ status: 'ok', stuck: [], held: 64, planned: 64 });
  expect([...port.held.keys()].every((id) => id.startsWith('m2|'))).toBe(true);
});

test('switching back while old alerts are stuck simply uses them again', async () => {
  const port = new FakePort();
  await refreshAlerts(input(port));
  port.failCancel = (id) => id.startsWith('m1|') && id.endsWith('isha.adhan');
  const { stuck } = await refreshAlerts(input(port, { masjidId: 'm2' }));
  expect(await refreshAlerts(input(port, { stuck }))).toMatchObject({ status: 'ok', stuck: [], planned: 64, held: 64 });
});

test('without permission nothing is added, and only another masjid’s alerts go', async () => {
  const port = new FakePort();
  await refreshAlerts(input(port));
  port.permission = 'denied';
  expect(await refreshAlerts(input(port, { prefs: prefs({ soundKey: 'silent' }) }))).toMatchObject({ status: 'off', replaced: 0, held: 64, coverageEnds: null });
  expect(await refreshAlerts(input(port, { masjidId: 'm2' }))).toMatchObject({ status: 'off', added: 0, held: 0 });
});

test('no masjid cancels everything', async () => {
  const port = new FakePort();
  await refreshAlerts(input(port));
  expect(await refreshAlerts(input(port, { masjidId: null, days: [] }))).toMatchObject({ status: 'ok', cancelled: 64, held: 0 });
});

test('a missing Adhan is reported once and plays the beep', async () => {
  const port = new FakePort();
  const report = await refreshAlerts(input(port, { prefs: prefs({ soundKey: 'adhan' }) }));
  expect(report.soundIssues).toEqual([{ key: 'adhan', issue: 'adhan_missing' }]);
  expect(new Set([...port.held.values()].map((a) => a.soundKey))).toEqual(new Set(['beep']));
});

test('a phone that cannot be asked is reported, not thrown', async () => {
  const port = new FakePort();
  port.pending = () => Promise.reject(new Error('dead'));
  expect(await refreshAlerts(input(port, { stuck: ['x'] }))).toMatchObject({ status: 'unavailable', error: 'dead', stuck: ['x'] });
});

test('two quick switches: the first stops, the last masjid is the one that stays', async () => {
  const port = new FakePort();
  const refresh = alertRefresher();
  const reports = await Promise.all([refresh(input(port)), refresh(input(port, { masjidId: 'm2' })), refresh(input(port, { masjidId: 'm3' }))]);
  expect(reports[0]!.superseded).toBe(true);
  expect(reports[1]).toBe(reports[2]);
  expect(port.held.size).toBe(64);
  expect([...port.held.keys()].every((id) => id.startsWith('m3|'))).toBe(true);
});
