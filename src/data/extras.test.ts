/// <reference types="jest" />
import { InvalidInputError, NotFoundError, ConstraintError } from './errors';
import type { TestStore } from './testing';
import { day, details, open } from './testSupport';

let store: TestStore;
let m: string;
let listener: jest.Mock;
beforeEach(async () => {
  store = await open();
  m = (await store.createMasjid(details({ country: 'IN' }))).id;
  listener = jest.fn();
  store.subscribe(listener);
});
afterEach(() => store.close());

const sql = (statement: string) => store.driver.read((c) => c.all<Record<string, unknown>>(statement));

describe('facts and settings of a masjid', () => {
  it('gathers only what is confirmed and live', async () => {
    await store.saveDays(m, [day('2026-12-01', { khutbah: 780 }), day('2026-12-02')]);
    await store.deleteDay(m, '2026-12-02');
    await store.setOverrides(m, '2026-12-03', { fajr: 301, ishaIqama: 1450 });
    await store.setOverrides(m, '2026-12-03', { fajr: null });
    await store.setIqamaRule(m, 'asr', { kind: 'fixed', at: 1000 });
    await store.setHijri(m, { offset: -1, advanceAtMaghrib: false });
    await store.setRamadanPrefs(m, { suhoorBeforeFajr: 5, taraweeh: { kind: 'after_isha', minutes: 15 }, rakats: 20 });
    await store.updateSettings({ ramadanPreview: true });
    await store.setCalcChoices(m, { asr: 'hanafi', ramadanIsha: false });

    const facts = await store.facts(m);
    expect(facts).toMatchObject({
      id: m, timezone: 'Asia/Kolkata', lat: 10.5, lon: 76.2, country: 'IN',
      hijri: { offset: -1, advanceAtMaghrib: false },
      ramadan: { suhoorBeforeFajr: 5, taraweeh: { kind: 'after_isha', minutes: 15 }, preview: true },
      choices: { asr: 'hanafi', ramadanIsha: false },
      overrides: [{ date: '2026-12-03', field: 'ishaIqama', at: 1450 }],
      iqamaRules: { asr: { kind: 'fixed', at: 1000 } },
    });
    expect(facts.history).toStrictEqual([{
      date: '2026-12-01', source: 'manual', adhan: day('2026-12-01').adhan, iqama: {}, khutbah: 780, estimatedAdhans: [],
    }]);
    await expect(store.facts('nope')).rejects.toThrow(NotFoundError);
  });

  it('has no location when the masjid has none', async () => {
    const bare = await store.createMasjid(details({ latitude: null, longitude: null, locationSource: null }));
    expect(await store.facts(bare.id)).toMatchObject({ lat: null, lon: null, ramadan: { preview: false }, choices: {} });
  });

  it('leaves undefined choices, clears null ones, and keeps Isha whole', async () => {
    await store.setCalcChoices(m, { method: 'karachi', isha: { mode: 'interval', minutes: 90 }, ramadanIsha: true });
    await store.setCalcChoices(m, { isha: { mode: 'angle', angle: 17 }, method: undefined });
    expect(await store.calcChoices(m)).toStrictEqual({ method: 'karachi', isha: { mode: 'angle', angle: 17 }, ramadanIsha: true });
    await store.setCalcChoices(m, { method: null, isha: null, ramadanIsha: null });
    expect(await store.calcChoices(m)).toStrictEqual({});
    listener.mockClear();
    await store.setCalcChoices(m, { method: null });
    expect(listener).not.toHaveBeenCalled();
  });

  it.each([
    [{ method: 'MWL' }], [{ fajrAngle: NaN }], [{ isha: { mode: 'angle' } }], [{ isha: { mode: 'interval', minutes: 1.5 } }],
    [{ asr: 'x' }], [{ ramadanIsha: 1 }],
  ])('refuses the choice %j', async (patch) => {
    await expect(store.setCalcChoices(m, patch as never)).rejects.toThrow(InvalidInputError);
    expect(await store.calcChoices(m)).toEqual({});
  });

  it('sets overrides all or nothing, replacing in place', async () => {
    await store.setOverrides(m, '2026-12-01', { fajr: 300, taraweeh: 1300 });
    await store.setOverrides(m, '2026-12-01', { fajr: 305 });
    expect(await store.overridesFor(m, '2026-12-01')).toEqual({ fajr: 305, taraweeh: 1300 });
    expect(await store.overridesFor(m, '2026-12-02')).toEqual({});
    await expect(store.setOverrides(m, '2026-12-01', { fajr: 310, asr: 2160 })).rejects.toThrow(InvalidInputError);
    await expect(store.setOverrides(m, '2026-02-30', { fajr: 310 })).rejects.toThrow(InvalidInputError);
    expect(await store.overridesFor(m, '2026-12-01')).toEqual({ fajr: 305, taraweeh: 1300 });
  });

  it('keeps a dismissed suggestion when the rule changes or goes back to automatic', async () => {
    await store.dismissIqamaSuggestion(m, 'fajr');
    const { fajr } = (await store.facts(m)).iqamaRules;
    expect(fajr).toEqual({ kind: 'gap', minutes: null, suggestionDismissedAt: expect.any(Number) });
    await store.setIqamaRule(m, 'fajr', { kind: 'gap', minutes: 20 });
    await store.setIqamaRule(m, 'fajr', null);
    expect((await store.facts(m)).iqamaRules.fajr).toEqual(fajr);
    await store.setIqamaRule(m, 'isha', { kind: 'gap', minutes: 10 });
    await store.setIqamaRule(m, 'isha', null);
    expect((await store.facts(m)).iqamaRules).not.toHaveProperty('isha');
  });
});

describe('a method the masjid follows', () => {
  const follows = { method: 'karachi', asr: 'standard' as const, minutes: { fajr: 1, sunrise: 0, dhuhr: 1, asr: 1, maghrib: 1, isha: 2 } };

  it('is saved with its Iqamas in one go, and can be left', async () => {
    await store.setCalcChoices(m, { highLatitude: 'seventh_of_night' });
    await store.setOverrides(m, '2026-12-03', { fajr: 301 });
    listener.mockClear();
    await store.follow(m, follows, { rules: { fajr: { kind: 'gap', minutes: 20 } }, days: { '2026-12-03': { ishaIqama: 1200 } } });
    expect(listener).toHaveBeenCalledTimes(1);
    const facts = await store.facts(m);
    expect(facts).toMatchObject({ follows, iqamaRules: { fajr: { kind: 'gap', minutes: 20 } }, choices: { highLatitude: 'seventh_of_night' }, history: [] });
    expect(await store.overridesFor(m, '2026-12-03')).toEqual({ fajr: 301, ishaIqama: 1200 });
    // Another choice keeps it.
    await store.setCalcChoices(m, { polar: 'aqrab_yaum' });
    expect((await store.facts(m)).follows).toEqual(follows);
    await store.unfollow(m);
    expect(await store.facts(m)).toMatchObject({ follows: null, iqamaRules: { fajr: { kind: 'gap', minutes: 20 } }, choices: { polar: 'aqrab_yaum' } });
  });

  it('is refused whole when any part is wrong', async () => {
    const none = { rules: {}, days: {} };
    await expect(store.follow(m, { ...follows, method: 'custom' }, none)).rejects.toThrow(InvalidInputError);
    await expect(store.follow(m, { ...follows, minutes: { ...follows.minutes, isha: 1.5 } }, none)).rejects.toThrow(InvalidInputError);
    await expect(store.follow(m, follows, { rules: { isha: { kind: 'fixed', at: -1 } }, days: {} })).rejects.toThrow(InvalidInputError);
    await expect(store.follow(m, follows, { rules: {}, days: { '2026-02-30': { ishaIqama: 1200 } } })).rejects.toThrow(InvalidInputError);
    expect(await store.facts(m)).toMatchObject({ follows: null, iqamaRules: {}, overrides: [] });
  });
});

describe('reminders, sounds and the phone\'s alerts', () => {
  it('has a default for every alert', async () => {
    const prefs = await store.alertPrefs(m);
    expect(prefs).toHaveLength(13);
    expect(prefs.find((p) => p.alert === 'fajr.adhan')).toEqual({ alert: 'fajr.adhan', enabled: true, leadMin: 0, soundKey: 'beep', vibrate: true });
    expect(prefs.find((p) => p.alert === 'isha.iqama')).toMatchObject({ enabled: false, leadMin: 10 });
    for (const alert of ['suhoor', 'iftar', 'taraweeh']) expect(prefs.find((p) => p.alert === alert)!.enabled).toBe(false);
  });

  it('maps custom sounds, and falls back to the beep when one is deleted', async () => {
    const sound = await store.addSound({ title: 'Mine', fileName: 'mine.caf', durationMs: 900 });
    expect(await store.listSounds()).toEqual([sound]);
    const pref = { alert: 'asr.adhan', enabled: true, leadMin: 0, soundKey: `custom:${sound.id}`, vibrate: false } as const;
    await store.setAlertPref(m, pref);
    expect(await store.alertPrefs(m)).toContainEqual(pref);
    await expect(store.setAlertPref(m, { ...pref, soundKey: 'custom:nope' })).rejects.toThrow(ConstraintError);
    await expect(store.setAlertPref(m, { ...pref, leadMin: 31 })).rejects.toThrow(InvalidInputError);
    expect(await store.deleteSound(sound.id)).toBe('mine.caf');
    expect(await store.deleteSound(sound.id)).toBeNull();
    expect(await store.alertPrefs(m)).toContainEqual({ ...pref, soundKey: 'beep' });
    expect(await store.listSounds()).toEqual([]);
  });

  it('replaces the scheduled list without telling subscribers', async () => {
    const row = { id: `${m}|2026-12-01|fajr.adhan`, masjidId: m, fireAt: 5, hash: 'h', state: 'pending' } as const;
    await store.replaceScheduled([row, { ...row, id: 'b', fireAt: 9, state: 'cancel_failed' }]);
    await store.replaceScheduled([row]);
    expect(await store.scheduledAlerts()).toEqual([row]);
    await expect(store.replaceScheduled([row, row])).rejects.toThrow(ConstraintError);
    expect(await store.scheduledAlerts()).toEqual([row]);
    expect(listener).not.toHaveBeenCalled();
  });

  it('records fasts for the whole app', async () => {
    await store.setFast('2027-02-09', true);
    await store.setFast('2027-02-08', false);
    await store.setFast('2027-03-20', true);
    listener.mockClear();
    await store.setFast('2027-02-09', true);
    expect(listener).not.toHaveBeenCalled();
    await store.deleteMasjid(m, null);
    expect(await store.getFasts('2027-02-08', '2027-02-09')).toEqual([{ date: '2027-02-08', completed: false }, { date: '2027-02-09', completed: true }]);
  });
});

describe('monthly import and drafts', () => {
  const dates = Array.from({ length: 31 }, (_, i) => `2026-12-${String(i + 1).padStart(2, '0')}`);
  const month = (importId: string) => dates.map((d) => day(d, { source: 'monthly_scan', importId, ifExists: 'replace' }));

  it('saves 31 days sharing several photos, keeps overrides, and forgets the photos with the last day', async () => {
    await store.setOverrides(m, '2026-12-05', { fajr: 299 });
    const id = await store.createImport(m, 'monthly', '2026-12', ['p1.jpg', 'p2.jpg']);
    await store.saveDays(m, [day('2026-11-30')]); // another save must not drop an import still being read
    expect(await store.photoFiles()).toEqual(['p1.jpg', 'p2.jpg']);
    await store.saveDays(m, month(id));
    expect((await store.getDay(m, '2026-12-31'))).toMatchObject({ source: 'monthly_scan', photo: 'p1.jpg' });
    expect(await store.overridesFor(m, '2026-12-05')).toEqual({ fajr: 299 });
    await store.saveDays(m, dates.slice(1).map((d) => day(d, { ifExists: 'replace' })));
    expect(await store.photoFiles()).toHaveLength(2);
    await store.deleteDay(m, '2026-12-01');
    expect(await store.photoFiles()).toEqual([]);
  });

  it('keeps a draft and its photos until it is deleted', async () => {
    const id = await store.createImport(m, 'monthly', '2026-12', ['p1.jpg', 'p2.jpg']);
    listener.mockClear();
    await store.saveDraft(id, { rows: [1] });
    await store.saveDraft(id, { rows: [1, 2] });
    expect(listener).not.toHaveBeenCalled();
    await store.saveDays(m, [day('2026-12-01', { importId: id })]);
    await store.deleteDay(m, '2026-12-01');
    await store.createImport(m, 'monthly', null, []);
    expect(await store.getDraft(m)).toEqual({
      importId: id, month: '2026-12', photos: ['p1.jpg', 'p2.jpg'], payload: { rows: [1, 2] }, updatedAt: expect.any(Number),
    });
    await store.deleteDraft(id);
    expect(await store.getDraft(m)).toBeNull();
    expect(await store.photoFiles()).toEqual([]);
    await expect(store.saveDraft(id, {})).rejects.toThrow(NotFoundError);
  });

  it('keeps the photos of saved days when the draft goes, and drops an abandoned import at the next one', async () => {
    const id = await store.createImport(m, 'monthly', '2026-12', ['kept.jpg']);
    await store.saveDraft(id, {});
    await store.saveDays(m, [day('2026-12-01', { importId: id })]);
    await store.deleteDraft(id);
    await store.createImport(m, 'monthly', null, ['abandoned.jpg']);
    await store.createImport(m, 'monthly', null, ['next.jpg']);
    expect((await store.photoFiles()).sort()).toEqual(['kept.jpg', 'next.jpg']);
  });

  it("refuses another masjid's import and erases drafts with their masjid", async () => {
    const other = (await store.createMasjid(details({ name: 'Other' }))).id;
    const id = await store.createImport(m, 'monthly', '2026-12', ['p.jpg']);
    await store.saveDraft(id, {});
    await expect(store.saveDays(other, month(id))).rejects.toThrow(InvalidInputError);
    expect(await store.history(other)).toEqual([]);
    await store.deleteMasjid(m, other);
    expect(await sql('SELECT * FROM scan_draft')).toEqual([]);
    expect(await store.photoFiles()).toEqual([]);
  });
});

test('the country the person picked reaches the engine as a code', async () => {
  const id = (await store.createMasjid(details({ country: 'Saudi Arabia', timezone: 'Asia/Riyadh' }))).id;
  expect((await store.facts(id)).country).toBe('SA');
});

test('every calculation choice the store takes is one the calculation can use', async () => {
  const { calculate, settingsFor } = jest.requireActual<typeof import('@/core/calc')>('@/core/calc');
  const base = settingsFor('karachi', { asr: 'standard', highLatitude: 'middle_of_night', polar: 'unresolved' });
  const works = (patch: object) => {
    try {
      calculate({ date: '2026-12-25', lat: 11, lon: 76, tz: 'Asia/Kolkata', settings: { ...base, ...patch } });
      return true;
    } catch {
      return false;
    }
  };
  const angles = [0, 0.5, 0.99, 1, 18, 30, 30.1];
  for (const patch of [
    ...angles.map((fajrAngle) => ({ fajrAngle })), ...angles.map((angle) => ({ isha: { mode: 'angle' as const, angle } })),
    ...[0, 1, 300, 301].map((minutes) => ({ isha: { mode: 'interval' as const, minutes } })),
  ]) {
    const taken = await store.setCalcChoices(m, patch).then(() => true, () => false);
    expect([patch, taken]).toEqual([patch, works(patch)]);
  }
});
