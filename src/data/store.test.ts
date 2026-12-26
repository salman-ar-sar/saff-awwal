/// <reference types="jest" />
/// <reference types="node" />
import { readFileSync } from 'node:fs';

import type { SaveDay } from '@/core/types';

import { createDriver, type RawConnection } from './driver';
import { CorruptDataError, DatesExistError, InvalidInputError, NextActiveRequiredError, NotFoundError } from './errors';
import { createStore } from './store';
import { createTestStore, type TestStore } from './testing';
import { day, deps, details, open, tempDir } from './testSupport';

const dir = tempDir();
afterAll(() => dir.remove());

let store: TestStore;
let masjid: string;
beforeEach(async () => {
  store = await open();
  masjid = (await store.createMasjid(details())).id;
});
afterEach(() => store.close());

const sql = (statement: string) => store.driver.read((c) => c.all<Record<string, unknown>>(statement));
const exec = (statement: string) => store.driver.read((c) => c.exec(statement));
const november = (n: number) => `2026-11-${String(n).padStart(2, '0')}`;

describe('masjids and settings', () => {
  it('starts with default settings and no masjid', async () => {
    const empty = await createTestStore();
    expect(await empty.settings()).toEqual({ activeMasjidId: null, theme: 'system', timeFormat: 'system', language: 'system', homeView: 'front_row', ramadanPreview: false });
    expect(await empty.listMasjids()).toEqual([]);
    await empty.close();
  });

  it('makes only the first masjid active and lists it first, then by name', async () => {
    const z = await store.createMasjid(details({ name: 'Zam Zam' }));
    await store.createMasjid(details({ name: 'al-Huda' }));
    expect((await store.settings()).activeMasjidId).toBe(masjid);
    expect((await store.listMasjids()).map((m) => m.name)).toEqual(['Masjid Noor', 'al-Huda', 'Zam Zam']);
    await store.setActive(z.id);
    expect((await store.listMasjids()).map((m) => m.name)).toEqual(['Zam Zam', 'al-Huda', 'Masjid Noor']);
    await expect(store.setActive('nope')).rejects.toThrow(NotFoundError);
    expect((await store.settings()).activeMasjidId).toBe(z.id);
  });

  it('gets and updates a masjid, keeping what the patch does not mention', async () => {
    expect(await store.getMasjid(masjid)).toEqual({ id: masjid, ...details(), hijriOffset: 0, hijriAdvanceAtMaghrib: true });
    await store.updateMasjid(masjid, { notes: 'side gate', city: 'Kochi' });
    const updated = await store.updateMasjid(masjid, { notes: null, city: undefined });
    expect(updated).toMatchObject({ name: 'Masjid Noor', city: 'Kochi', notes: null, latitude: 10.5 });
    expect(await store.getMasjid('nope')).toBeNull();
    await expect(store.updateMasjid('nope', { name: 'x' })).rejects.toThrow(NotFoundError);
  });

  it('updates settings without letting the caller move the active pointer', async () => {
    const result = await store.updateSettings({ language: 'ar', timeFormat: '24h', activeMasjidId: null } as never);
    expect(result).toEqual({ activeMasjidId: masjid, theme: 'system', timeFormat: '24h', language: 'ar', homeView: 'front_row', ramadanPreview: false });
  });

  it('reads calculation choices with only the chosen keys', async () => {
    expect(await store.calcChoices(masjid)).toEqual({});
    await exec(`INSERT INTO calc_profile (masjid_id, user_isha_mode, user_isha_interval, user_asr, fitted_method, updated_at)
      VALUES ('${masjid}', 'interval', 90, 'hanafi', 'MWL', 1)`);
    expect(await store.calcChoices(masjid)).toStrictEqual({ isha: { mode: 'interval', minutes: 90 }, asr: 'hanafi' });
  });
});

describe('saving days', () => {
  it('round-trips every field, and leaves absent ones absent', async () => {
    const full = day(november(6), {
      source: 'daily_scan', iqama: { fajr: 300, isha: 1450 }, khutbah: 780, jumuahSalah: 795,
      adhan: { fajr: 300, sunrise: 370, dhuhr: 750, asr: 960, maghrib: 1130, isha: 1445 },
      estimatedAdhans: ['fajr', 'sunrise'], acceptedWarnings: ['jump_over_15', 'gap_over_90'],
    });
    full.iqama.isha = 1460; // 00:20 on the next date
    await store.saveDays(masjid, [full, day(november(7))]);

    const { ifExists: _a, ...expected } = full;
    expect(await store.getDay(masjid, november(6))).toStrictEqual({ ...expected, photo: null, id: expect.any(String), confirmedAt: expect.any(Number) });
    const bare = (await store.getDay(masjid, november(7)))!;
    expect(bare.iqama).toStrictEqual({});
    expect(bare).not.toHaveProperty('khutbah');
    expect(bare).not.toHaveProperty('jumuahSalah');
    expect(bare.estimatedAdhans).toEqual([]);
    expect(bare.acceptedWarnings).toEqual([]);
    expect(await sql(`SELECT fajr_iqama_min f, khutbah_min k FROM timetable_day WHERE service_date = '${november(7)}'`))
      .toEqual([{ f: null, k: null }]);
  });

  it('keeps an Iqama with a gap of 0, including at midnight of the service date', async () => {
    await store.saveDays(masjid, [day(november(1), {
      adhan: { fajr: 0, sunrise: 370, dhuhr: 750, asr: 960, maghrib: 1130, isha: 1210 }, iqama: { fajr: 0, maghrib: 1130 },
    })]);
    expect((await store.getDay(masjid, november(1)))!.iqama).toStrictEqual({ fajr: 0, maghrib: 1130 });
  });

  it('saves a 31 day month with mixed skip and replace, never touching overrides', async () => {
    const dates = Array.from({ length: 31 }, (_, i) => `2026-12-${String(i + 1).padStart(2, '0')}`);
    await store.saveDays(masjid, dates.slice(0, 10).map((d) => day(d, { iqama: { fajr: 320 }, khutbah: 780 })));
    await exec(`INSERT INTO day_override (id, masjid_id, service_date, field, value_min, created_at, updated_at)
      VALUES ('o', '${masjid}', '2026-12-01', 'dhuhrIqama', 790, 1, 1)`);
    const before = await sql('SELECT id, service_date, created_at, updated_at FROM timetable_day ORDER BY service_date');
    const overrides = await sql('SELECT * FROM day_override');

    const month = dates.map((d, i) => day(d, {
      ifExists: i % 2 === 0 ? 'replace' : 'skip', source: 'monthly_scan',
      adhan: { fajr: 301, sunrise: 370, dhuhr: 750, asr: 960, maghrib: 1130, isha: 1210 },
    }));
    const result = await store.saveDays(masjid, month);
    expect(result.skipped).toEqual(['2026-12-02', '2026-12-04', '2026-12-06', '2026-12-08', '2026-12-10']);
    expect(result.saved).toHaveLength(26);
    expect(await store.history(masjid)).toHaveLength(31);

    const after = await sql('SELECT id, service_date, created_at, updated_at FROM timetable_day ORDER BY service_date');
    expect(after).toHaveLength(31); // replaced in place, no soft-deleted twins
    expect(after[0]).toMatchObject({ id: before[0]!.id, created_at: before[0]!.created_at });
    expect(after[0]!.updated_at).toBeGreaterThan(before[0]!.updated_at as number);
    expect(after[1]).toEqual(before[1]);
    const replaced = (await store.getDay(masjid, '2026-12-01'))!;
    expect(replaced).toMatchObject({ source: 'monthly_scan', iqama: {} });
    expect(replaced).not.toHaveProperty('khutbah');
    expect((await store.getDay(masjid, '2026-12-02'))!.iqama).toEqual({ fajr: 320 });
    expect(await sql('SELECT * FROM day_override')).toEqual(overrides);
  });

  it("'stop' writes nothing and lists every taken date", async () => {
    await store.saveDays(masjid, [day(november(2)), day(november(3))]);
    const before = await sql('SELECT * FROM timetable_day');
    const listener = jest.fn();
    store.subscribe(listener);
    const call = store.saveDays(masjid, [
      day(november(1)), day(november(2)), day(november(3)),
      day(november(4), { ifExists: 'replace' }),
    ]);
    await expect(call).rejects.toThrow(DatesExistError);
    await expect(store.saveDays(masjid, [day(november(2)), day(november(3))])).rejects.toMatchObject({
      code: 'dates_exist', dates: [november(2), november(3)],
    });
    expect(await sql('SELECT * FROM timetable_day')).toEqual(before);
    expect(listener).not.toHaveBeenCalled();
  });

  it('rejects the same date twice in one call', async () => {
    await expect(store.saveDays(masjid, [day(november(1)), day(november(1), { ifExists: 'skip' })])).rejects.toThrow(InvalidInputError);
    expect(await store.history(masjid)).toEqual([]);
  });

  it('rejects values SQLite would silently alter or accept', async () => {
    const adhan = day(november(1)).adhan;
    const bad: SaveDay[] = [
      day(november(1), { adhan: { ...adhan, fajr: 300.5 } }),
      day(november(1), { iqama: { fajr: NaN } }),
      day(november(1), { iqama: { fajr: '320' as never } }),
      day(november(1), { khutbah: Infinity }),
      day('2026-02-30'),
      day(november(1), { estimatedAdhans: ['tahajjud' as never] }),
      day(november(1), { acceptedWarnings: ['nope' as never] }),
    ];
    for (const d of bad) await expect(store.saveDays(masjid, [day(november(9)), d])).rejects.toThrow(InvalidInputError);
    expect(await store.history(masjid)).toEqual([]);
  });

  it('deletes a day softly, and the date can be saved again', async () => {
    await store.saveDays(masjid, [day(november(1))]);
    await store.deleteDay(masjid, november(1));
    expect(await store.getDay(masjid, november(1))).toBeNull();
    await store.saveDays(masjid, [day(november(1))]);
    expect(await store.history(masjid)).toHaveLength(1);
    expect(await sql('SELECT * FROM timetable_day')).toHaveLength(2);
  });

  it('orders history newest first, with exclude and limit', async () => {
    await store.saveDays(masjid, [day(november(3)), day(november(10)), day('2025-12-31'), day(november(5))]);
    const dates = async (opts?: Parameters<TestStore['history']>[1]) => (await store.history(masjid, opts)).map((d) => d.date);
    expect(await dates()).toEqual([november(10), november(5), november(3), '2025-12-31']);
    expect(await dates({ excludeDate: november(10), limit: 2 })).toEqual([november(5), november(3)]);
    expect(await dates({ limit: 0 })).toEqual([]);
    await expect(dates({ limit: -1 })).rejects.toThrow(InvalidInputError);
  });

  it('finds the nearest other day, preferring the earlier on a tie', async () => {
    const nearest = async (date: string) => (await store.nearestDay(masjid, date))?.date ?? null;
    expect(await nearest(november(5))).toBeNull();
    await store.saveDays(masjid, [day(november(3)), day(november(7)), day('2026-10-30'), day(november(5))]);
    expect(await nearest(november(5))).toBe(november(3)); // excludes itself; 3 and 7 tie
    expect(await nearest(november(6))).toBe(november(5));
    expect(await nearest('2026-11-01')).toBe('2026-10-30'); // across months: 2 days each way
    await expect(nearest('yesterday')).rejects.toThrow(InvalidInputError);
  });

  it('reports conflicts for taken dates only', async () => {
    await store.saveDays(masjid, [day(november(2), { source: 'copy' }), day(november(3))]);
    expect(await store.conflicts(masjid, [november(3), november(1), november(2), november(2)])).toEqual([
      { date: november(2), source: 'copy' }, { date: november(3), source: 'manual' },
    ]);
    expect(await store.conflicts(masjid, [])).toEqual([]);
  });

  it('keeps two masjids apart', async () => {
    const other = (await store.createMasjid(details({ name: 'Other' }))).id;
    await store.saveDays(masjid, [day(november(1)), day(november(2))]);
    await store.saveDays(other, [day(november(1), { khutbah: 800 })]);
    expect(await store.history(other)).toHaveLength(1);
    expect((await store.getDay(masjid, november(1)))!).not.toHaveProperty('khutbah');
    expect(await store.conflicts(other, [november(2)])).toEqual([]);
    expect((await store.nearestDay(other, november(2)))!.date).toBe(november(1));
    await store.deleteDay(other, november(2));
    await store.deleteDay(other, november(1));
    expect(await store.history(masjid)).toHaveLength(2);
  });
});

describe('corrupt data', () => {
  it.each([
    ["estimated_adhans = '{oops'"], ["estimated_adhans = '{}'"], ["estimated_adhans = '[\"noon\"]'"],
    ["accepted_warnings = 'oops'"], ['fajr_min = 300.5'],
  ])('is a typed error, not a default: %s', async (assignment) => {
    await store.saveDays(masjid, [day(november(1))]);
    await exec(`PRAGMA ignore_check_constraints = ON; UPDATE timetable_day SET ${assignment}`);
    await expect(store.getDay(masjid, november(1))).rejects.toThrow(CorruptDataError);
    await expect(store.history(masjid)).rejects.toThrow(CorruptDataError);
  });

  it('does not invent settings if the row is gone', async () => {
    await exec('DELETE FROM app_state');
    await expect(store.settings()).rejects.toThrow(CorruptDataError);
  });
});

describe('subscribe', () => {
  it('notifies once per committed write and never otherwise', async () => {
    const listener = jest.fn();
    const stop = store.subscribe(listener);
    const count = async (op: Promise<unknown>) => {
      listener.mockClear();
      await op.catch(() => undefined);
      return listener.mock.calls.length;
    };
    expect(await count(store.createMasjid(details({ name: 'B' })))).toBe(1);
    expect(await count(store.updateMasjid(masjid, { city: 'x' }))).toBe(1);
    expect(await count(store.updateSettings({ theme: 'light' }))).toBe(1);
    expect(await count(store.saveDays(masjid, [day(november(1)), day(november(2))]))).toBe(1);
    expect(await count(store.deleteDay(masjid, november(1)))).toBe(1);
    // No change, or rolled back.
    expect(await count(store.deleteDay(masjid, november(1)))).toBe(0);
    expect(await count(store.saveDays(masjid, [day(november(2), { ifExists: 'skip' })]))).toBe(0);
    expect(await count(store.updateMasjid(masjid, {}))).toBe(0);
    expect(await count(store.updateSettings({}))).toBe(0);
    expect(await count(store.setActive(masjid))).toBe(0);
    expect(await count(store.createMasjid(details({ name: '' })))).toBe(0);
    expect(await count(store.deleteMasjid(masjid, null))).toBe(0);
    expect(await count(store.settings())).toBe(0);
    stop();
    expect(await count(store.updateSettings({ theme: 'dark' }))).toBe(0);
  });

  it('lets a listener read the committed data, and a throwing one does not fail the save', async () => {
    const log = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    let seen: Promise<unknown> | undefined;
    store.subscribe(() => {
      throw new Error('screen bug');
    });
    store.subscribe(() => {
      seen = store.getDay(masjid, november(1));
    });
    await expect(store.saveDays(masjid, [day(november(1))])).resolves.toEqual({ saved: [november(1)], skipped: [] });
    expect(await seen).toMatchObject({ date: november(1) });
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });
});

describe('deleting a masjid', () => {
  it('requires a live replacement while others remain', async () => {
    const other = (await store.createMasjid(details({ name: 'Other' }))).id;
    await expect(store.deleteMasjid(masjid, null)).rejects.toThrow(NextActiveRequiredError);
    await expect(store.deleteMasjid(masjid, masjid)).rejects.toThrow(InvalidInputError);
    await expect(store.deleteMasjid(masjid, 'nope')).rejects.toThrow(NotFoundError);
    await expect(store.deleteMasjid('nope', other)).rejects.toThrow(NotFoundError);
    expect(await store.listMasjids()).toHaveLength(2);
    await store.deleteMasjid(masjid, other);
    expect((await store.settings()).activeMasjidId).toBe(other);
    await store.deleteMasjid(other, null);
    expect((await store.settings()).activeMasjidId).toBeNull();
    expect(await store.listMasjids()).toEqual([]);
    const next = await store.createMasjid(details());
    expect((await store.settings()).activeMasjidId).toBe(next.id);
  });

  it('leaves the pointer alone when the masjid was not active', async () => {
    const other = (await store.createMasjid(details({ name: 'Other' }))).id;
    const third = (await store.createMasjid(details({ name: 'Third' }))).id;
    await store.deleteMasjid(other, third);
    expect((await store.settings()).activeMasjidId).toBe(masjid);
  });

  it('refuses further use of a deleted masjid', async () => {
    await store.deleteMasjid(masjid, null);
    expect(await store.getMasjid(masjid)).toBeNull();
    await expect(store.saveDays(masjid, [day(november(1))])).rejects.toThrow(NotFoundError);
    await expect(store.setActive(masjid)).rejects.toThrow(NotFoundError);
    await expect(store.calcChoices(masjid)).rejects.toThrow(NotFoundError);
    await expect(store.deleteMasjid(masjid, null)).rejects.toThrow(NotFoundError);
  });

  it('erases every row of the masjid, and leaves nothing private in the file', async () => {
    const path = dir.file('wipe.db');
    const s = await open(path);
    const secret = await s.createMasjid(details({
      name: 'SECRETNAME', nameAr: 'SECRETARABIC', city: 'SECRETCITY', country: 'SECRETLAND',
      latitude: 12.345678, longitude: 65.432109, notes: 'SECRETNOTES',
    }));
    const kept = await s.createMasjid(details({ name: 'Kept' }));
    await s.saveDays(secret.id, [day(november(1))]);
    await s.saveDays(kept.id, [day(november(1))]);
    const id = secret.id;
    await s.driver.read((c) => c.exec(`
      INSERT INTO calc_profile (masjid_id, user_method, fitted_method, fitted_fajr_angle, fitted_isha_angle, fitted_asr,
        fitted_high_lat, fitted_polar, fitted_at, fit_version, updated_at)
        VALUES ('${id}', 'MWL', 'MWL', 18, 17, 'standard', 'twilight_angle', 'unresolved', 1, 1, 1);
      INSERT INTO day_override (id, masjid_id, service_date, field, value_min, created_at, updated_at) VALUES ('o', '${id}', '2026-11-01', 'fajr', 301, 1, 1);
      INSERT INTO iqama_rule (id, masjid_id, prayer, kind, created_at, updated_at) VALUES ('r', '${id}', 'fajr', 'gap', 1, 1);
      INSERT INTO adhan_offset VALUES ('${id}', '2026-11-01', 'fajr', 60, 1);
      INSERT INTO scheduled_alert VALUES ('a', '${id}', 1, 'h', 'pending');
      INSERT INTO scan_import VALUES ('i', '${id}', 'daily', NULL, 1, 1, NULL);
      INSERT INTO scan_photo VALUES ('p', 'i', 0, 'photo.jpg', 1, NULL);
      INSERT INTO scan_draft VALUES ('i', '{"n":"SECRETDRAFT"}', 1);
      INSERT INTO reminder_pref (masjid_id, alert, enabled, lead_min, updated_at) VALUES ('${id}', 'fajr.adhan', 1, 10, 1);
      INSERT INTO ramadan_pref (masjid_id, rakats, notes, updated_at) VALUES ('${id}', 20, 'SECRETRAMADAN', 1);
    `));

    await s.deleteMasjid(id, kept.id);

    const names = await s.driver.read((c) => c.all<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table'"));
    let dump = '';
    for (const { name } of names) dump += JSON.stringify(await s.driver.read((c) => c.all(`SELECT * FROM ${name}`)));
    expect(dump).not.toMatch(/SECRET|12\.345678|65\.432109/);
    expect(dump).not.toContain(id);
    for (const table of ['day_override', 'iqama_rule', 'adhan_offset', 'scheduled_alert', 'scan_import', 'scan_photo', 'scan_draft', 'reminder_pref', 'ramadan_pref', 'calc_profile']) {
      expect(await s.driver.read((c) => c.all(`SELECT 1 FROM ${table}`))).toEqual([]);
    }
    expect(await s.history(kept.id)).toHaveLength(1);
    await s.close(); // checkpoints the WAL into the main file
    expect(readFileSync(path).toString('latin1')).not.toMatch(/SECRET/);
  });
});

describe('durability and concurrency', () => {
  it('keeps everything across close and reopen', async () => {
    const path = dir.file('durable.db');
    const a = await open(path);
    const m = await a.createMasjid(details({ nameAr: 'النور', notes: 'n' }));
    await a.saveDays(m.id, [day(november(1), { iqama: { asr: 960 }, estimatedAdhans: ['fajr'] })]);
    await a.updateSettings({ theme: 'dark', language: 'ar' });
    const snapshot = [await a.settings(), await a.listMasjids(), await a.history(m.id)];
    await a.close();
    const b = await open(path);
    expect([await b.settings(), await b.listMasjids(), await b.history(m.id)]).toEqual(snapshot);
    await b.close();
  });

  it('rolls back a save that dies part way through', async () => {
    const path = dir.file('crash.db');
    const a = await open(path);
    const m = await a.createMasjid(details());
    await a.saveDays(m.id, [day(november(1))]);
    let inserts = 0;
    const failing = createDriver({
      exec: (s) => a.driver.read((c) => c.exec(s)),
      all: <T>(s: string, p?: (string | number | null)[]) => a.driver.read((c) => c.all<T>(s, p)),
      run: async (s, p) => {
        if (s.includes('INSERT INTO timetable_day') && ++inserts === 3) throw new Error('crash');
        await a.driver.read((c) => c.run(s, p));
      },
      close: async () => undefined,
    } satisfies RawConnection);
    let n = 0;
    const crashing = createStore(failing, { now: deps().now, uuid: () => `crash-${++n}` });
    const month = [1, 2, 3, 4, 5].map((n) => day(november(n), { ifExists: 'replace', khutbah: 800 }));
    await expect(crashing.saveDays(m.id, month)).rejects.toThrow('crash');
    await a.close();
    const b = await open(path);
    expect(await b.history(m.id)).toHaveLength(1);
    expect(await b.getDay(m.id, november(1))).not.toHaveProperty('khutbah');
    await b.close();
  });

  it('serialises overlapping calls, so a failure never takes another write with it', async () => {
    const listener = jest.fn();
    store.subscribe(listener);
    const results = await Promise.allSettled([
      store.saveDays(masjid, [day(november(1)), day(november(2))]),
      store.saveDays(masjid, [day(november(3)), day(november(4), { khutbah: 800, jumuahSalah: 700 })]),
      store.saveDays(masjid, [day(november(5))]),
      store.saveDays(masjid, [day(november(1))]),
      store.saveDays(masjid, [day(november(6))]),
    ]);
    expect(results.map((r) => r.status)).toEqual(['fulfilled', 'rejected', 'fulfilled', 'rejected', 'fulfilled']);
    expect((await store.history(masjid)).map((d) => d.date)).toEqual([november(6), november(5), november(2), november(1)]);
    expect(listener).toHaveBeenCalledTimes(3);
  });

  it('does not let a read see an unfinished transaction, and picks one active masjid', async () => {
    const empty = await createTestStore();
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const writing = empty.driver.transaction(async (c) => {
      await c.run("UPDATE app_state SET theme = 'dark'");
      await gate;
      throw new Error('abort');
    });
    const reading = empty.settings();
    release();
    await expect(writing).rejects.toThrow('abort');
    expect((await reading).theme).toBe('system');

    const [first] = await Promise.all([1, 2, 3].map((n) => empty.createMasjid(details({ name: `M${n}` }))));
    expect((await empty.settings()).activeMasjidId).toBe(first!.id);
    await empty.close();
  });
});
