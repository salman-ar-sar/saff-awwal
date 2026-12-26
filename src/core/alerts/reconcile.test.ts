import { applySteps, latestWins, planner, reconcile, type Step } from '.';
import { FakePort, native, prefs, week } from './testing';
import { zone } from '../zone';
import type { NativeAlert } from '../types';

const start = '2026-12-21';
const now = zone.toInstant(start, 0, 'Europe/London');
const wantedFor = (id = 'm1', limit = 64, p = prefs(), from = now) => planner.plan(id, week(start, 9, { id, ramadan: true }), p, from, limit).alerts.map(native);
const summary = (steps: Step[]) => steps.map((s) => (s.kind === 'cancel' ? `${s.reason}:${s.ids.length}` : s.kind))
  .reduce<string[]>((all, s) => (all.at(-1)?.startsWith(s) ? all : [...all, s]), []);

async function run(port: FakePort, wanted: NativeAlert[], masjidId: string | null = 'm1', stuck: string[] = [], cap = 64) {
  const pending = await port.pending();
  const steps = reconcile({ masjidId, wanted, pending, stuck, cap });
  return { steps, result: await applySteps(steps, { port, pending, cap }) };
}

test('a first run adds nearest first, with "open the app" last, and a second writes nothing', async () => {
  const port = new FakePort();
  const wanted = wantedFor();
  const { result } = await run(port, wanted);
  expect(result).toEqual({ added: 64, replaced: 0, cancelled: 0, failures: [], stuck: [], noSlot: [], superseded: false, held: 64 });
  expect(port.log.at(-1)).toBe('put m1|openApp');
  port.log = [];
  expect((await run(port, wanted)).steps).toEqual([]);
  expect(port.log).toEqual([]);
});

test('switching masjid with a full phone cancels the old one first and never passes the limit', async () => {
  const port = new FakePort();
  await run(port, wantedFor('m1'));
  const { steps, result } = await run(port, wantedFor('m2'), 'm2');
  expect(summary(steps)).toEqual(['otherMasjid:64', 'add']);
  expect(result).toMatchObject({ added: 64, cancelled: 64, held: 64 });
  expect(port.most).toBe(64);
  expect([...port.held.keys()].every((id) => id.startsWith('m2|'))).toBe(true);
});

test('changed alerts are replaced in place, without a cancel', async () => {
  const port = new FakePort();
  await run(port, wantedFor());
  const { steps, result } = await run(port, wantedFor('m1', 64, prefs({ soundKey: 'silent' })));
  expect(summary(steps)).toEqual(['replace']);
  expect(result).toMatchObject({ replaced: 63, added: 0 }); // "open the app" keeps its own sound
});

test('frees only the slots it needs, latest first, before adding', async () => {
  const port = new FakePort();
  const some = ['fajr.adhan', 'isha.adhan', 'taraweeh', 'suhoor', 'iftar', 'asr.adhan', 'maghrib.iqama', 'isha.iqama', 'asr.iqama'];
  await run(port, wantedFor('m1', 64, prefs({}, some))); // 63 and one
  const { steps } = await run(port, wantedFor('m1', 64, prefs({}, ['fajr.adhan', 'dhuhr.adhan'])));
  expect(summary(steps)).toEqual(['makeRoom:7', 'add', 'replace', 'notWanted:49']);
  const room = steps[0] as Extract<Step, { kind: 'cancel' }>;
  expect(room.ids[0]).toBe('m1|2026-12-27|taraweeh');
  expect(room.ids.every((id) => id >= 'm1|2026-12-27')).toBe(true);
  expect(port.most).toBe(64);
});

test('no masjid: everything goes', async () => {
  const port = new FakePort();
  await run(port, wantedFor());
  await run(port, [], null);
  expect(port.held.size).toBe(0);
});

test('stuck alerts hold their slots: the total stays within the limit and they are tried again', async () => {
  const port = new FakePort();
  await run(port, wantedFor('m1'));
  port.failCancel = (id) => id.endsWith('fajr.adhan');
  const first = await run(port, wantedFor('m2'), 'm2');
  expect(first.result.stuck).toHaveLength(5);
  expect(first.result.noSlot).toHaveLength(5);
  expect(port.held.size).toBe(64);

  const second = await run(port, wantedFor('m2', 64 - 5), 'm2', first.result.stuck);
  expect(second.result).toMatchObject({ noSlot: [], stuck: first.result.stuck });
  expect(port.held.has('m2|openApp')).toBe(true);

  port.failCancel = () => false;
  const third = await run(port, wantedFor('m2'), 'm2', second.result.stuck);
  expect(third.result).toMatchObject({ stuck: [], failures: [], noSlot: [], held: 64 });
  expect(port.most).toBe(64);
});

test('a failure at any one write leaves the rest in place, and the next run repairs it', async () => {
  const setUp = async () => {
    const port = new FakePort();
    await run(port, wantedFor('old', 10), 'old');
    for (const a of wantedFor('m1', 40, prefs({ soundKey: 'silent' }, ['fajr.adhan', 'isha.adhan', 'suhoor']))) port.held.set(a.id, a);
    port.log = [];
    port.most = 0;
    return port;
  };
  const wanted = wantedFor('m1', 64, prefs({}, ['fajr.adhan', 'asr.adhan', 'isha.adhan', 'dhuhr.iqama', 'maghrib.iqama', 'taraweeh', 'iftar', 'maghrib.adhan', 'fajr.iqama']));
  const clean = await setUp();
  const { result: ideal } = await run(clean, wanted);
  const writes = clean.log.length;
  expect(ideal.failures).toEqual([]);

  for (let broken = 0; broken < writes; broken++) {
    const port = await setUp();
    const before = new Set(port.held.keys());
    port.failWrite = (n) => n === writeAt;
    const writeAt = broken + 10; // setUp made 10
    const { result } = await run(port, wanted);
    expect(result.failures.length).toBeGreaterThan(0);
    expect(port.most).toBeLessThanOrEqual(64);
    expect(result.held).toBe(port.held.size);
    // Whatever was there and is still wanted is there now.
    for (const a of wanted) if (before.has(a.id)) expect(port.held.has(a.id)).toBe(true);
    port.failWrite = () => false;
    await run(port, wanted, 'm1', result.stuck);
    expect(new Map([...port.held].sort())).toEqual(new Map([...clean.held].sort()));
  }
});

test('a newer run stops an older one between two steps', async () => {
  const port = new FakePort();
  const steps = reconcile({ masjidId: 'm1', wanted: wantedFor(), pending: [], stuck: [], cap: 64 });
  let asked = 0;
  const result = await applySteps(steps, { port, pending: [], cap: 64, superseded: () => ++asked > 3 });
  expect(result).toMatchObject({ added: 3, superseded: true, held: 3 });
});

describe('latestWins', () => {
  const setUp = () => {
    const log: string[] = [];
    const finish: (() => void)[] = [];
    const request = latestWins(async (name: string, superseded) => {
      log.push(`start ${name}`);
      await new Promise<void>((done) => finish.push(done));
      log.push(`end ${name}${superseded() ? ' early' : ''}`);
      if (name === 'bad') throw new Error(name);
      return name;
    });
    return { log, finish, request };
  };
  const settle = () => new Promise((done) => setTimeout(done, 0));

  test('one at a time; the waiting request is replaced by a newer one', async () => {
    const { log, finish, request } = setUp();
    const all = [request('a'), request('b'), request('c')];
    finish[0]!();
    await settle();
    finish[1]!();
    expect(await Promise.all(all)).toEqual(['a', 'c', 'c']);
    expect(log).toEqual(['start a', 'end a early', 'start c', 'end c']);
  });

  test('a run that throws does not block the next', async () => {
    const { finish, request } = setUp();
    const bad = request('bad');
    const good = request('good');
    finish[0]!();
    await expect(bad).rejects.toThrow('bad');
    await settle();
    finish[1]!();
    expect(await good).toBe('good');
  });
});
