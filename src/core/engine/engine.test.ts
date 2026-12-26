import { calculate, settingsFor } from '../calc';
import { hijriMonth } from '../hijri';
import type { AdhanEvent, CalcSettings, ConfirmedDay, MasjidFacts, Prayer, ResolvedDay, ServiceDate, Timed } from '../types';
import { zone } from '../zone';
import { engine, ramadanIshaOn } from '.';
import { nearestTo, sourcesFor } from './nearest';
import { EVENTS, dayOf, factsOf, hm } from './testing';

const PRAYERS: Prayer[] = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
const CITY = {
  kozhikode: { timezone: 'Asia/Kolkata', lat: 11.2588, lon: 75.7804, country: 'IN' },
  london: { timezone: 'Europe/London', lat: 51.5176, lon: -0.0655, country: 'GB' },
  newYork: { timezone: 'America/New_York', lat: 40.7128, lon: -74.006, country: 'US' },
  sydney: { timezone: 'Australia/Sydney', lat: -33.8688, lon: 151.2093, country: 'AU' },
  makkah: { timezone: 'Asia/Riyadh', lat: 21.4225, lon: 39.8262, country: 'SA' },
  helsinki: { timezone: 'Europe/Helsinki', lat: 60.17, lon: 24.94, country: 'FI' },
  tromso: { timezone: 'Europe/Oslo', lat: 69.65, lon: 18.96, country: 'NO' },
  apia: { timezone: 'Pacific/Apia', lat: -13.8333, lon: -171.7667, country: 'WS' },
};
const settings = (method: Parameters<typeof settingsFor>[0], more: Partial<CalcSettings> = {}): CalcSettings =>
  ({ ...settingsFor(method, { asr: 'standard', highLatitude: 'middle_of_night', polar: 'unresolved' }), ...more });

/** A board that follows a method exactly, a few minutes later, so the right answer on any other date is known. */
const LATER: Record<AdhanEvent, number> = { fajr: 2, sunrise: 0, dhuhr: 5, asr: 1, maghrib: 3, isha: 4 };
function board(city: { timezone: string; lat: number; lon: number }, s: CalcSettings, date: ServiceDate, more: Partial<ConfirmedDay> = {}): ConfirmedDay {
  const { instants } = calculate({ date, lat: city.lat, lon: city.lon, tz: city.timezone, settings: s });
  const adhan = Object.fromEntries(EVENTS.map((e) => [e, zone.toWall(date, Math.round(instants[e]! / 60_000 + LATER[e]) * 60_000, city.timezone)]));
  return { date, source: 'manual', adhan: adhan as ConfirmedDay['adhan'], iqama: {}, estimatedAdhans: [], ...more };
}
const resolve = (m: MasjidFacts, date: ServiceDate) => engine.resolve(m, engine.fit(m), date);
const at = (t: Timed | null | undefined) => t?.at ?? null;
const from = (t: Timed | null) => (t?.from.kind === 'estimate' ? t.from.from : t?.from.kind);
const gap = (day: ResolvedDay, p: Prayer) => (day.iqama[p]!.instant - day.adhan[p]!.instant) / 60_000;
const shiftWalls = (d: ConfirmedDay, by: Partial<Record<Prayer, number>>): ConfirmedDay['iqama'] =>
  Object.fromEntries(Object.entries(by).map(([p, n]) => [p, d.adhan[p as Prayer] + n]));

describe('where a time comes from', () => {
  const saved = dayOf(['2026-12-10', '05:14', '06:38', '12:23', '15:39', '18:06', '19:20'], { iqama: { fajr: hm('05:39'), dhuhr: hm('12:43') } });
  const m = factsOf({ ...CITY.kozhikode, history: [saved], overrides: [{ date: '2026-12-10', field: 'asr', at: hm('15:45') }, { date: '2026-12-11', field: 'asr', at: hm('15:46') }] });

  test('override, then confirmed, then estimate, then calculation', () => {
    const day = resolve(m, '2026-12-10');
    expect(day.adhan.asr).toMatchObject({ at: hm('15:45'), from: { kind: 'override' } });
    expect(day.adhan.fajr).toMatchObject({ at: hm('05:14'), from: { kind: 'confirmed' } });
    const next = resolve(m, '2026-12-11');
    expect(next.adhan.asr).toMatchObject({ at: hm('15:46'), from: { kind: 'override' } });
    expect(next.adhan.fajr!.from).toMatchObject({ kind: 'estimate', from: ['2026-12-10'], low: false });
    const none = resolve({ ...m, history: [], overrides: [] }, '2026-12-11');
    for (const e of EVENTS) expect(none.adhan[e]!.from).toEqual({ kind: 'calculated' });
    for (const p of PRAYERS) expect(none.iqama[p]).toBeNull();
  });

  test('an Adhan the board did not show stays an estimate and teaches nothing', () => {
    const wrong = { ...saved, adhan: { ...saved.adhan, fajr: hm('04:00') }, estimatedAdhans: ['fajr' as const] };
    const facts = { ...m, history: [wrong] };
    expect(engine.fit(facts).offsetsSec.map((o) => o.prayer)).not.toContain('fajr');
    const day = resolve(facts, '2026-12-10');
    expect(day.adhan.fajr!.at).toBe(hm('04:00'));
    expect(day.adhan.fajr!.from.kind).toBe('calculated');
    const both = { ...m, history: [wrong, dayOf(['2026-12-19', '05:19', '06:43', '12:27', '15:43', '18:10', '19:25'])] };
    expect(resolve(both, '2026-12-10').adhan.fajr!.from).toMatchObject({ kind: 'estimate', from: ['2026-12-19'] });
  });

  test('a confirmed estimate is shown as confirmed and never learned from', () => {
    const own = { ...saved, date: '2026-12-12', source: 'estimate_confirmed' as const };
    const facts = { ...m, history: [saved, own] };
    expect(engine.fit(facts)).toEqual(engine.fit(m));
    expect(resolve(facts, '2026-12-12').adhan.fajr!.from.kind).toBe('confirmed');
    expect(from(resolve(facts, '2026-12-13').iqama.fajr)).toEqual(['2026-12-10']);
  });

  test('confidence falls with distance and rises with the number of dates', () => {
    const confidence = (facts: MasjidFacts, date: ServiceDate) => {
      const f = resolve(facts, date).adhan.dhuhr!.from;
      return f.kind === 'estimate' ? f.confidence : NaN;
    };
    expect(confidence(m, '2026-12-11')).toBeGreaterThan(confidence(m, '2027-01-10'));
    expect(resolve(m, '2027-04-10').adhan.dhuhr!.from).toMatchObject({ low: true });
    const [one, two] = ['2026-12-10', '2026-12-01'].map((d) => board(CITY.kozhikode, settings('karachi'), d)) as [ConfirmedDay, ConfirmedDay];
    expect(confidence({ ...m, history: [two, one] }, '2026-12-11')).toBeGreaterThan(confidence({ ...m, history: [one] }, '2026-12-11'));
  });
});

describe('without a location', () => {
  const saved = dayOf(['2026-12-11', '05:14', '06:38', '12:23', '15:39', '18:06', '19:20'], { iqama: { fajr: hm('05:39') }, khutbah: hm('13:05') });
  const m = factsOf({
    timezone: 'Asia/Kolkata', history: [saved], overrides: [{ date: '2026-12-18', field: 'fajr', at: hm('05:20') }],
    iqamaRules: { dhuhr: { kind: 'fixed', at: hm('12:45') }, fajr: { kind: 'gap', minutes: 20 }, khutbah: { kind: 'fixed', at: hm('13:05') } },
  });
  test('a saved day shows what was saved', () => {
    const day = resolve(m, '2026-12-11');
    expect([at(day.adhan.fajr), at(day.iqama.fajr), at(day.iqama.dhuhr), at(day.jumuah!.khutbah)]).toEqual([hm('05:14'), hm('05:39'), null, hm('13:05')]);
  });
  test('any other day has its overrides and nothing else, and no fixed Iqama on its own', () => {
    const day = resolve(m, '2026-12-18');
    expect(day.adhan).toMatchObject({ fajr: { at: hm('05:20') }, sunrise: null, dhuhr: null, asr: null, maghrib: null, isha: null });
    expect(Object.values(day.iqama)).toEqual([null, null, null, null, null]);
    expect(day.jumuah).toEqual({ khutbah: null, salah: null });
    expect(day.issues).toEqual([]);
  });
  test('half a location is none', () => {
    expect(resolve({ ...m, lat: 11 }, '2026-12-20').adhan.dhuhr).toBeNull();
  });
});

describe('clock changes', () => {
  // [city, method, confirmed before, confirmed after, a date on each side of the change]
  test.each([
    ['london', 'spring', '2026-03-20', '2026-04-08', ['2026-03-27', '2026-03-28', '2026-03-29', '2026-03-30']],
    ['london', 'autumn', '2026-10-15', '2026-11-04', ['2026-10-24', '2026-10-25', '2026-10-26']],
    ['newYork', 'spring', '2026-03-01', '2026-03-18', ['2026-03-07', '2026-03-08', '2026-03-09']],
    ['newYork', 'autumn', '2026-10-22', '2026-11-10', ['2026-10-31', '2026-11-01', '2026-11-02']],
    ['sydney', 'spring', '2026-09-25', '2026-10-12', ['2026-10-03', '2026-10-04', '2026-10-05']],
    ['sydney', 'autumn', '2026-03-28', '2026-04-14', ['2026-04-04', '2026-04-05', '2026-04-06']],
  ] as const)('%s in %s: estimates follow the clock, and gaps keep their real length', (name, _season, before, after, dates) => {
    const city = CITY[name];
    const s = settings(name === 'newYork' ? 'north_america' : 'muslim_world_league');
    const day = (date: ServiceDate) => {
      const d = board(city, s, date);
      return { ...d, iqama: shiftWalls(d, { fajr: 20, isha: 15 }) };
    };
    for (const history of [[day(before), day(after)], [day(before)], [day(after)]]) {
      const m = factsOf({ ...city, history });
      const fit = engine.fit(m);
      for (const date of dates) {
        const [got, want] = [engine.resolve(m, fit, date), board(city, s, date)];
        for (const e of EVENTS) expect(Math.abs(got.adhan[e]!.at - want.adhan[e])).toBeLessThanOrEqual(1);
        expect([gap(got, 'fajr'), gap(got, 'isha')]).toEqual([20, 15]);
      }
    }
  });
});

describe('settings', () => {
  const s = settings('egyptian', { asr: 'hanafi' });
  const history = ['2026-01-10', '2026-03-10', '2026-05-10', '2026-07-10', '2026-09-10'].map((d) => board(CITY.london, s, d));
  const m = factsOf({ ...CITY.london, history });

  test('nothing saved: the usual method for the country', () => {
    expect(engine.fit(factsOf(CITY.kozhikode)).settings).toEqual(settings('karachi'));
    expect(engine.fit(factsOf({ timezone: 'Asia/Kolkata' })).offsetsSec).toEqual([]);
  });
  test('found from the board', () => {
    const { settings: found, consistent } = engine.fit(m);
    expect(found).toMatchObject({ asr: 'hanafi', fajrAngle: 19.5, isha: { mode: 'angle', angle: 17.5 } });
    expect(Object.values(consistent)).toEqual([true, true, true, true, true, true]);
  });
  test('an Isha a fixed time after Maghrib is found', () => {
    const dates = ['2026-01-10', '2026-04-10', '2026-06-10', '2026-09-10', '2026-11-10'];
    const days = dates.map((d) => board({ ...CITY.newYork }, settings('custom', { fajrAngle: 16, isha: { mode: 'interval', minutes: 75 } }), d));
    expect(engine.fit(factsOf({ ...CITY.newYork, history: days })).settings).toMatchObject({ method: 'custom', fajrAngle: 16, isha: { mode: 'interval', minutes: 75 } });
  });
  test.each<Partial<CalcSettings>>([
    { asr: 'standard' }, { fajrAngle: 15 }, { isha: { mode: 'interval', minutes: 60 } }, { highLatitude: 'seventh_of_night' },
    { polar: 'aqrab_yaum' }, { method: 'karachi' }, { method: 'custom' }, { method: 'karachi', fajrAngle: 13 },
    { method: 'moonsighting_committee', isha: { mode: 'angle', angle: 14 }, asr: 'standard' },
  ])('a choice is never changed: %p', (choices) => {
    const { settings: found } = engine.fit({ ...m, choices });
    expect(found).toMatchObject(choices);
    if (choices.method && !choices.fajrAngle) expect(found.fajrAngle).toBe(18);
    if (choices.method && !choices.isha) expect(found.isha).toEqual({ mode: 'angle', angle: 18 });
  });
  test('one mistyped day does not change the method', () => {
    const typo = { ...history[2]!, adhan: { ...history[2]!.adhan, fajr: history[2]!.adhan.fajr + 60 } };
    expect(engine.fit({ ...m, history: history.map((d, i) => (i === 2 ? typo : d)) }).settings.fajrAngle).toBe(19.5);
  });
  test('the order of the history does not matter', () => {
    expect(engine.fit({ ...m, history: [...history].reverse() })).toEqual(engine.fit(m));
  });
});

describe('which dates count as near', () => {
  const on = (...dates: string[]) => dates.map((date) => ({ date }));
  test('the two sides, weighted by distance', () => {
    const { parts } = sourcesFor(on('2026-01-01', '2026-01-31'), '2026-01-11')!;
    expect(parts.map((p) => [p.item.date, Number(p.weight.toFixed(3))])).toEqual([['2026-01-01', 0.667], ['2026-01-31', 0.333]]);
  });
  test('past the end, the same season a year earlier beats a recent date in another season', () => {
    const dates = on('2025-07-01', '2025-10-01', '2026-01-01');
    expect(nearestTo(dates, '2026-06-28')!.item.date).toBe('2025-07-01');
    expect(nearestTo(dates, '2026-01-20')!.item.date).toBe('2026-01-01');
    expect(sourcesFor([...dates, ...on('2026-12-01')], '2026-06-28')!.parts.map((p) => p.item.date)).toEqual(['2025-07-01']);
  });
  test('the date itself, and nothing at all', () => {
    expect(sourcesFor(on('2026-01-01', '2026-01-05', '2026-01-09'), '2026-01-05')).toMatchObject({ parts: [{ item: { date: '2026-01-05' }, weight: 1 }], away: 0 });
    expect(sourcesFor([], '2026-01-05')).toBeNull();
  });
});

describe('Iqama', () => {
  const s = settings('karachi');
  const early = board(CITY.kozhikode, s, '2026-12-01');
  const late = board(CITY.kozhikode, s, '2026-12-21');
  const history = [
    { ...early, iqama: { ...shiftWalls(early, { fajr: 25, dhuhr: 20, maghrib: 5 }), isha: hm('20:00') } },
    { ...late, iqama: { ...shiftWalls(late, { fajr: 32, dhuhr: 20 }), isha: hm('20:00') } },
  ];
  const m = factsOf({ ...CITY.kozhikode, history });

  test('the exact gap of the nearest date that has it, never a mean', () => {
    expect([gap(resolve(m, '2026-12-10'), 'fajr'), gap(resolve(m, '2026-12-13'), 'fajr')]).toEqual([25, 32]);
    expect(from(resolve(m, '2026-12-10').iqama.fajr)).toEqual(['2026-12-01']);
    const sunset = resolve(m, '2026-12-20'); // the nearer date has no Maghrib Iqama
    expect([gap(sunset, 'maghrib'), from(sunset.iqama.maghrib)]).toEqual([5, ['2026-12-01']]);
    expect(sunset.iqama.asr).toBeNull();
  });
  test('a rule comes first on a day that is not saved', () => {
    const day = resolve({ ...m, iqamaRules: { fajr: { kind: 'gap', minutes: 40 }, isha: { kind: 'fixed', at: hm('20:15') }, dhuhr: { kind: 'gap', minutes: null } } }, '2026-12-10');
    expect([gap(day, 'fajr'), at(day.iqama.isha), gap(day, 'dhuhr')]).toEqual([40, hm('20:15'), 20]);
    expect(day.iqama.isha!.from.kind).toBe('estimate');
  });
  test('a fixed time before the Adhan is left out, with the reason', () => {
    const day = resolve({ ...m, iqamaRules: { isha: { kind: 'fixed', at: hm('19:00') } } }, '2026-12-10');
    expect(day.iqama.isha).toBeNull();
    expect(day.issues).toContainEqual(expect.objectContaining({ code: 'iqama_before_adhan', severity: 'block', field: 'ishaIqama' }));
  });
  test('it is never called calculated', () => {
    const day = resolve({ ...m, history: [], iqamaRules: { fajr: { kind: 'gap', minutes: 20 } } }, '2026-12-10');
    expect(day.adhan.fajr!.from.kind).toBe('calculated');
    expect(day.iqama.fajr!.from).toMatchObject({ kind: 'estimate', from: [], low: true });
  });

  describe('when an Adhan is overridden', () => {
    const on = (date: ServiceDate, minutes: number, more: Partial<MasjidFacts> = {}) => {
      const base = resolve(m, date);
      const facts = { ...m, overrides: [{ date, field: 'dhuhr' as const, at: base.adhan.dhuhr!.at + minutes }], ...more };
      return { base, day: resolve(facts, date), facts };
    };
    test.each(['2026-12-01', '2026-12-10'])('a gap moves with it (%s)', (date) => {
      const { base, day } = on(date, 7);
      expect(day.iqama.dhuhr!.at - base.iqama.dhuhr!.at).toBe(7);
      expect(day.iqama.fajr).toEqual(base.iqama.fajr);
    });
    test('its own override stays', () => {
      const { facts } = on('2026-12-01', 7);
      const day = resolve({ ...facts, overrides: [...facts.overrides, { date: '2026-12-01', field: 'dhuhrIqama', at: hm('12:50') }] }, '2026-12-01');
      expect(day.iqama.dhuhr).toMatchObject({ at: hm('12:50'), from: { kind: 'override' } });
    });
    test('a fixed time stays, and goes once the Adhan has passed it', () => {
      const iqamaRules = { dhuhr: { kind: 'fixed' as const, at: history[0]!.iqama.dhuhr! } };
      const { day } = on('2026-12-01', 7, { iqamaRules });
      expect(day.iqama.dhuhr).toMatchObject({ at: history[0]!.iqama.dhuhr, from: { kind: 'confirmed' } });
      const over = on('2026-12-01', 25, { iqamaRules }).day;
      expect(over.iqama.dhuhr).toBeNull();
      expect(over.issues.map((i) => i.code)).toContain('iqama_before_adhan');
    });
  });

  test('a fixed clock time is offered once it has held while the Adhan moved', () => {
    const third = { ...board(CITY.kozhikode, s, '2026-11-10') };
    const days = [{ ...third, iqama: { ...shiftWalls(third, { dhuhr: 20 }), isha: hm('20:00') } }, ...history];
    const facts = { ...m, history: days };
    expect(engine.suggestFixedIqama(facts)).toEqual([{ prayer: 'isha', at: hm('20:00'), dates: ['2026-11-10', '2026-12-01', '2026-12-21'] }]);
    expect(engine.suggestFixedIqama(m)).toEqual([]);
    expect(engine.suggestFixedIqama({ ...facts, iqamaRules: { isha: { kind: 'gap', minutes: null, suggestionDismissedAt: 1 } } })).toEqual([]);
    expect(engine.suggestFixedIqama({ ...facts, history: days.map((d) => ({ ...d, source: 'estimate_confirmed' as const })) })).toEqual([]);
  });
});

describe('Friday', () => {
  const s = settings('karachi');
  const history = [board(CITY.kozhikode, s, '2026-12-04', { khutbah: hm('13:05') }), board(CITY.kozhikode, s, '2026-12-11', { khutbah: hm('13:10'), jumuahSalah: hm('13:30') })];
  const m = factsOf({ ...CITY.kozhikode, history });
  test('only on Fridays', () => {
    expect(resolve(m, '2026-12-17').jumuah).toBeNull();
    expect(resolve(m, '2026-12-18').jumuah).toMatchObject({ khutbah: { at: hm('13:10') }, salah: { at: hm('13:30') } });
  });
  test('saved, then rule, then the nearest date that has it; an override beats all', () => {
    expect(resolve(m, '2026-12-04').jumuah).toMatchObject({ khutbah: { at: hm('13:05'), from: { kind: 'confirmed' } }, salah: { at: hm('13:30'), from: { from: ['2026-12-11'] } } });
    const ruled = { ...m, iqamaRules: { khutbah: { kind: 'fixed' as const, at: hm('13:15') } } };
    expect(at(resolve(ruled, '2026-12-18').jumuah!.khutbah)).toBe(hm('13:15'));
    expect(at(resolve(ruled, '2026-12-11').jumuah!.khutbah)).toBe(hm('13:10'));
    expect(resolve({ ...ruled, overrides: [{ date: '2026-12-11', field: 'khutbah', at: hm('12:50') }] }, '2026-12-11').jumuah!.khutbah).toMatchObject({ at: hm('12:50'), from: { kind: 'override' } });
  });
  test('a clock time stays the same after a clock change', () => {
    const city = CITY.london;
    const facts = factsOf({ ...city, history: [board(city, settings('muslim_world_league'), '2026-03-27', { khutbah: hm('13:15') })] });
    expect(at(resolve(facts, '2026-04-03').jumuah!.khutbah)).toBe(hm('13:15'));
  });
});

describe('far north', () => {
  const june = '2026-06-21';
  test('60N summer, nothing known: Fajr and Isha are blank, the rest is there', () => {
    const { adhan, issues } = resolve(factsOf(CITY.helsinki), june);
    expect([adhan.fajr, adhan.isha]).toEqual([null, null]);
    for (const e of ['sunrise', 'dhuhr', 'asr', 'maghrib'] as const) expect(adhan[e]).not.toBeNull();
    expect(issues).toEqual([]);
    expect(resolve(factsOf(CITY.helsinki), '2026-12-21').adhan.fajr).not.toBeNull();
  });
  test('a rule the user chose fills them, and so does a confirmed date', () => {
    const chosen = resolve(factsOf({ ...CITY.helsinki, choices: { highLatitude: 'seventh_of_night' } }), june);
    expect(chosen.adhan.fajr!.from).toEqual({ kind: 'calculated' });
    expect(chosen.adhan.isha!.instant).toBeGreaterThan(chosen.adhan.maghrib!.instant);
    const s = settings('muslim_world_league', { highLatitude: 'seventh_of_night' });
    const summer = factsOf({ ...CITY.helsinki, history: ['2026-05-25', '2026-06-10', '2026-07-05'].map((d) => board(CITY.helsinki, s, d)) });
    for (const e of ['fajr', 'isha'] as const) expect(Math.abs(resolve(summer, june).adhan[e]!.at - board(CITY.helsinki, s, june).adhan[e])).toBeLessThanOrEqual(2);
    expect(resolve(summer, june).adhan.isha!.from).toMatchObject({ low: false });
  });
  test('winter dates alone say little about summer nights: low confidence', () => {
    const m = factsOf({ ...CITY.london, history: [board(CITY.london, settings('muslim_world_league'), '2026-05-20')] });
    expect(resolve(m, '2026-05-24').adhan.fajr!.from).toMatchObject({ kind: 'estimate', low: true });
    expect(resolve(m, '2026-05-24').adhan.dhuhr!.from).toMatchObject({ kind: 'estimate', low: false });
  });
  test('Isha after midnight, with its Iqama, belongs to the evening before', () => {
    const s = settings('muslim_world_league');
    const saved = board(CITY.helsinki, s, '2026-06-20');
    expect(saved.adhan.isha).toBeGreaterThan(1440);
    const m = factsOf({ ...CITY.helsinki, history: [{ ...saved, iqama: { isha: saved.adhan.isha + 10 } }] });
    const day = resolve(m, june);
    expect(day.adhan.isha!.at).toBeGreaterThan(1440);
    expect(gap(day, 'isha')).toBe(10);
    expect(day.adhan.isha!.instant).toBe(zone.toInstant(june, day.adhan.isha!.at, CITY.helsinki.timezone));
  });
  test('a Fajr before midnight is kept and is not called missing', () => {
    // Far west in its timezone's opposite sense: solar midnight falls before the clock's.
    const place = { timezone: 'Atlantic/Azores', lat: 60, lon: 5, country: null };
    const { adhan, issues } = resolve(factsOf({ ...place, choices: { highLatitude: 'middle_of_night' } }), june);
    expect(adhan.fajr!.at).toBeLessThan(0);
    expect(issues.map((i) => i.code)).not.toContain('missing_adhan');
  });
  test('Tromso: what the sun does not give is null, and nothing throws all year', () => {
    const m = factsOf(CITY.tromso);
    const fit = engine.fit(m);
    expect(engine.resolve(m, fit, june).adhan).toMatchObject({ sunrise: null, maghrib: null, fajr: null, isha: null });
    expect(engine.resolve(m, fit, '2026-12-21').adhan).toMatchObject({ sunrise: null, asr: null, maghrib: null });
    for (let i = 0; i < 365; i += 5) expect(() => engine.resolve(m, fit, zone.addDays('2026-01-01', i))).not.toThrow();
  });
  test('Tromso: dates the masjid did confirm in the midnight sun are followed', () => {
    const s = settings('muslim_world_league', { polar: 'aqrab_balad' });
    const m = factsOf({ ...CITY.tromso, history: ['2026-06-01', '2026-06-15', '2026-07-01'].map((d) => board(CITY.tromso, s, d)) });
    expect(engine.fit(m).settings.polar).not.toBe('unresolved');
    expect(resolve(m, june).adhan.maghrib!.from.kind).toBe('estimate');
  });
});

test('Apia, across the date line: estimates land on their own date', () => {
  const s = settings('muslim_world_league');
  const m = factsOf({ ...CITY.apia, history: ['2026-06-01', '2026-07-01'].map((d) => board(CITY.apia, s, d)) });
  const [got, want] = [resolve(m, '2026-06-19'), board(CITY.apia, s, '2026-06-19')];
  for (const e of EVENTS) expect(Math.abs(got.adhan[e]!.at - want.adhan[e])).toBeLessThanOrEqual(1);
  expect(got.jumuah).not.toBeNull(); // a Friday there, a Thursday by UTC for most of its day
});

describe('Ramadan', () => {
  const s = settings('karachi');
  const ramadan = { suhoorBeforeFajr: 5, taraweeh: { kind: 'after_isha' as const, minutes: 15 }, preview: false };
  const m = factsOf({ ...CITY.kozhikode, ramadan, history: [board(CITY.kozhikode, s, '2026-02-10')] });
  test('its times, only in the month, unless previewed', () => {
    const day = resolve(m, '2026-02-18');
    expect(day.hijri).toEqual({ year: 1447, month: 9, day: 1 });
    expect(day.adhan.fajr!.at - day.ramadan!.suhoorEnds!.at).toBe(5);
    expect(day.ramadan!.iftar).toEqual(day.adhan.maghrib);
    expect(day.ramadan!.taraweeh!.at - day.adhan.isha!.at).toBe(15);
    expect(resolve(m, '2026-02-16').ramadan).toBeNull();
    expect(resolve({ ...m, hijri: { ...m.hijri, offset: 1 } }, '2026-02-17').ramadan!.iftar).not.toBeNull();
    expect(resolve({ ...m, ramadan: { ...ramadan, preview: true } }, '2026-06-17').ramadan).not.toBeNull();
  });
  test('Taraweeh is on the evening before a fast, preview or not', () => {
    const month = hijriMonth(1447, 9)!;
    const [eve, last] = [zone.addDays(month[0]!, -1), month[month.length - 1]!];
    for (const preview of [false, true]) {
      const facts = { ...m, ramadan: { ...ramadan, preview } };
      expect(resolve(facts, eve).ramadan!.taraweeh).not.toBeNull();
      expect(resolve(facts, last).ramadan).toMatchObject({ iftar: { at: expect.any(Number) }, taraweeh: null });
    }
    expect(resolve(m, eve).ramadan).toMatchObject({ suhoorEnds: null, iftar: null });
    expect(resolve({ ...m, ramadan: { ...ramadan, preview: true } }, eve).ramadan!.iftar).not.toBeNull();
    const own = { ...m, overrides: [{ date: last, field: 'taraweeh' as const, at: hm('21:00') }] };
    expect(resolve(own, last).ramadan!.taraweeh).toBeNull();
  });
  test('Taraweeh: an override first; a fixed time before Isha is left out', () => {
    const fixed = (minutes: number) => ({ ...m, ramadan: { ...ramadan, taraweeh: { kind: 'fixed' as const, minutes } } });
    expect(resolve(fixed(hm('20:45')), '2026-02-18').ramadan!.taraweeh).toMatchObject({ at: hm('20:45'), from: { kind: 'confirmed' } });
    const bad = resolve(fixed(hm('18:00')), '2026-02-18');
    expect(bad.ramadan!.taraweeh).toBeNull();
    expect(bad.issues.map((i) => i.field)).toContain('taraweeh');
    const own = { ...m, overrides: [{ date: '2026-02-18', field: 'taraweeh' as const, at: hm('21:00') }] };
    expect(resolve(own, '2026-02-18').ramadan!.taraweeh).toMatchObject({ at: hm('21:00'), from: { kind: 'override' } });
  });
  test('past the Hijri table the day still resolves', () => {
    expect(resolve(m, '2090-01-01')).toMatchObject({ hijri: null, ramadan: null, adhan: { dhuhr: { at: expect.any(Number) } } });
  });

  describe("Umm al-Qura's later Isha", () => {
    const makkah = factsOf(CITY.makkah);
    const month = hijriMonth(1447, 9)!;
    const [first, before] = [month[0]!, zone.addDays(month[0]!, -1)];
    const night = (facts: MasjidFacts, date: ServiceDate) => {
      const { adhan } = resolve(facts, date);
      return Math.round((adhan.isha!.instant - adhan.maghrib!.instant) / 60_000);
    };
    test('on in Saudi Arabia, off elsewhere, and the choice decides', () => {
      expect([ramadanIshaOn(makkah), ramadanIshaOn({ ...makkah, country: 'sa' }), ramadanIshaOn({ ...makkah, country: 'QA' }), ramadanIshaOn({ ...makkah, country: null })]).toEqual([true, true, false, false]);
      expect([ramadanIshaOn({ ...makkah, choices: { ramadanIsha: false } }), ramadanIshaOn({ country: 'GB', choices: { ramadanIsha: true } })]).toEqual([false, true]);
      expect([night(makkah, before), night(makkah, first), night({ ...makkah, choices: { ramadanIsha: false } }, first)]).toEqual([90, 120, 90]);
      expect(night({ ...makkah, choices: { method: 'qatar', ramadanIsha: true } }, first)).toBe(90);
      expect(engine.fit({ ...makkah, choices: { ramadanIsha: true } }).settings).not.toHaveProperty('ramadanIsha');
    });
    const published = (date: ServiceDate): ConfirmedDay => {
      const d = board(CITY.makkah, settings('umm_al_qura'), date);
      return month.includes(date) ? { ...d, adhan: { ...d.adhan, isha: d.adhan.isha + 30 } } : d;
    };
    test('a date confirmed in Ramadan predicts the days after it, and the other way round', () => {
      const after = zone.addDays(month[month.length - 1]!, 3);
      for (const [source, target] of [[month[25]!, after], [before, first]] as const) {
        const m1 = { ...makkah, choices: { method: 'umm_al_qura' }, history: [published(source)] };
        const isha = resolve(m1, target).adhan.isha!;
        expect(Math.abs(isha.at - published(target).adhan.isha)).toBeLessThanOrEqual(1);
        expect(isha.from).toMatchObject({ kind: 'estimate', low: true });
        expect(resolve(m1, zone.addDays(source, 1)).adhan.isha!.from).toMatchObject({ low: target === after ? false : true });
      }
    });
    test('saved times and overrides are left alone', () => {
      const saved = published(first);
      expect(at(resolve({ ...makkah, history: [saved] }, first).adhan.isha)).toBe(saved.adhan.isha);
      expect(at(resolve({ ...makkah, overrides: [{ date: first, field: 'isha', at: hm('20:30') }] }, first).adhan.isha)).toBe(hm('20:30'));
    });
  });
});

describe('any place, any history', () => {
  let seed = 7;
  const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647); // the same "random" cases on every run
  const between = (low: number, high: number) => low + random() * (high - low);

  test('a day is in order, and every estimate names saved dates', () => {
    const zones = ['Asia/Kolkata', 'Europe/London', 'America/New_York', 'Australia/Sydney', 'Pacific/Apia', 'America/Sao_Paulo'];
    const lons: Record<string, number> = { 'Asia/Kolkata': 78, 'Europe/London': 0, 'America/New_York': -75, 'Australia/Sydney': 150, 'Pacific/Apia': -172, 'America/Sao_Paulo': -46 };
    for (let run = 0; run < 60; run++) {
      const timezone = zones[run % zones.length]!;
      const city = { timezone, lat: between(-45, 45), lon: lons[timezone]! + between(-5, 5), country: null };
      const s = settings((['karachi', 'north_america', 'egyptian', 'umm_al_qura'] as const)[run % 4]!, { asr: random() < 0.5 ? 'standard' : 'hanafi' });
      const dates = [...new Set(Array.from({ length: 1 + Math.floor(random() * 8) }, () => zone.addDays('2025-06-01', Math.floor(random() * 500))))].sort();
      const history = dates.map((d) => {
        const day = board(city, s, d);
        return { ...day, iqama: shiftWalls(day, { fajr: 20, dhuhr: 15, asr: 10, maghrib: 5, isha: 10 }) };
      });
      const m = factsOf({ ...city, history });
      const fit = engine.fit(m);
      for (let i = 0; i < 12; i++) {
        const day = engine.resolve(m, fit, zone.addDays('2025-06-01', Math.floor(random() * 700)));
        const order = PRAYERS.flatMap((p) => (p === 'fajr' ? [day.adhan.fajr, day.iqama.fajr, day.adhan.sunrise] : [day.adhan[p], day.iqama[p]]));
        order.reduce((last, t) => {
          expect(t!.instant).toBeGreaterThan(last);
          expect(t!.instant % 60_000).toBe(0);
          return t!.instant;
        }, 0);
        expect(day.issues.filter((x) => x.severity === 'block')).toEqual([]);
        for (const t of order) if (t!.from.kind === 'estimate') for (const d of t!.from.from) expect(dates).toContain(d);
      }
    }
  });

  test('anywhere on Earth: no throw, and a day out of order says so', () => {
    for (let run = 0; run < 150; run++) {
      const m = factsOf({ timezone: 'UTC', lat: between(-90, 90), lon: between(-60, 60), choices: random() < 0.5 ? { highLatitude: 'middle_of_night' } : {} });
      const day = resolve(m, zone.addDays('2026-01-01', Math.floor(random() * 365)));
      const times = EVENTS.map((e) => day.adhan[e]?.instant).filter((t) => t !== undefined);
      const ordered = times.every((t, i) => i === 0 || t > times[i - 1]!);
      expect(ordered || day.issues.some((x) => x.code === 'out_of_order')).toBe(true);
    }
  });
});

test('a year of history is fitted, and a screenful resolved, quickly', () => {
  const s = settings('muslim_world_league');
  const history = Array.from({ length: 365 }, (_, i) => {
    const d = board(CITY.london, s, zone.addDays('2026-01-01', i));
    return { ...d, iqama: shiftWalls(d, { fajr: 20, dhuhr: 15 }) };
  });
  const m = factsOf({ ...CITY.london, history });
  engine.fit(m); // warm up
  let start = performance.now();
  const fit = engine.fit(m);
  const fitting = performance.now() - start;
  start = performance.now();
  for (let i = 0; i < 8; i++) engine.resolve(m, fit, zone.addDays('2027-01-02', i));
  const resolving = performance.now() - start;
  if (process.env.PRINT) process.stdout.write(`fit ${fitting.toFixed(0)} ms, 8 days ${resolving.toFixed(1)} ms`);
  expect(fitting).toBeLessThan(300);
  expect(resolving).toBeLessThan(100);
});

describe('a Khutbah after the clocks go forward', () => {
  const winter = dayOf(['2027-03-26', '04:20', '05:50', '12:07', '15:25', '18:24', '19:50'], { khutbah: hm('12:30'), jumuahSalah: hm('12:45') });
  const london = factsOf({ timezone: 'Europe/London', lat: 51.5, lon: 0, country: 'GB', history: [winter] });
  test('is left out where it would come before Dhuhr, by habit or by rule, and says so', () => {
    for (const m of [london, { ...london, iqamaRules: { khutbah: { kind: 'fixed' as const, at: hm('12:30') } } }]) {
      const day = resolve(m, '2027-04-02');
      expect(day.adhan.dhuhr!.at).toBeGreaterThan(hm('13:00'));
      expect(day.jumuah).toEqual({ khutbah: null, salah: null });
      expect(day.issues.filter((i) => i.severity === 'block').map((i) => i.field)).toEqual(['khutbah', 'jumuahSalah']);
    }
  });
  test('is kept for a masjid that is known to hold it before Dhuhr, and when typed for that date', () => {
    const early = { ...winter, date: '2027-03-19', khutbah: hm('11:45') };
    expect(resolve({ ...london, history: [early, winter] }, '2027-04-02').jumuah!.khutbah!.at).toBe(hm('12:30'));
    expect(resolve({ ...london, overrides: [{ date: '2027-04-02', field: 'khutbah', at: hm('12:30') }] }, '2027-04-02').jumuah!.khutbah!.from.kind).toBe('override');
  });
});

test('times confirmed from an estimate are shown as confirmed and never learned from', () => {
  const own = dayOf(['2026-12-10', '05:14', '06:38', '12:23', '15:39', '18:06', '19:20'], { iqama: { asr: hm('15:54') }, khutbah: hm('12:40') });
  const filled = dayOf(['2026-12-18', '05:18', '06:43', '12:27', '15:43', '18:10', '19:24'], {
    iqama: { asr: hm('16:13') }, khutbah: hm('13:00'), fromEstimate: ['asr', 'asrIqama', 'khutbah'],
  });
  const m = factsOf({ ...CITY.kozhikode, history: [own, filled] });
  expect(resolve(m, '2026-12-18').iqama.asr).toMatchObject({ at: hm('16:13'), from: { kind: 'confirmed' } });
  expect(resolve(m, '2026-12-18').adhan.asr!.from.kind).toBe('confirmed');
  expect(engine.fit(m).offsetsSec.filter((o) => o.prayer === 'asr').map((o) => o.date)).toEqual(['2026-12-10']);
  const next = resolve(m, '2026-12-25');
  expect(gap(next, 'asr')).toBe(15);
  expect(next.jumuah!.khutbah).toMatchObject({ at: hm('12:40'), from: { from: ['2026-12-10'] } });
});
