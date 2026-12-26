import { METHODS, settingsFor, suggestMethod, type MethodId } from '../calc';
import type { AdhanEvent, CalcSettings, Fit, MasjidFacts } from '../types';
import { EVENTS, MINUTE, followed, learnable, placeOf, ramadanIshaExtra, savedInstants, sunTimes, type Instants } from './sun';

/** Raise when the same history could give different settings, so stored fits are made again. */
export const FIT_VERSION = 1;

const SAMPLE_DAYS = 18; // spread over the history: more days cost time and change nothing
const ANGLES = Array.from({ length: 17 }, (_, i) => 12 + i / 2); // 12 to 20 degrees
const INTERVAL_DAYS = 4; // an Isha that is a fixed time after Maghrib shows only over several dates
const SLIP_DATES = 5;
const RULES: readonly CalcSettings['highLatitude'][] = ['middle_of_night', 'seventh_of_night', 'twilight_angle'];
const POLAR: readonly CalcSettings['polar'][] = ['unresolved', 'aqrab_balad', 'aqrab_yaum'];

/**
 * How badly a set of times explains the board, from board minus calculation in minutes. A constant difference is
 * taken up by the offset, so it counts for little. What matters is a difference that changes over the year.
 */
function misfit(differences: (number | null)[], bias = 0.05): number {
  const r = differences.filter((x) => x !== null);
  if (r.length === 0) return 0;
  const middle = [...r].sort((a, b) => a - b)[r.length >> 1]!;
  // Among several dates, one far off is a slip, so past 5 minutes it hardly adds. Among a few, it may be the pattern.
  const far = r.length >= SLIP_DATES ? 0.1 : 10;
  const cost = (x: number) => (Math.abs(x) <= 5 ? x * x : 25 + far * (Math.abs(x) - 5));
  return r.reduce((sum, x) => sum + cost(x - middle), 0) / r.length + bias * cost(middle);
}

const CUSTOM = 0.4; // a published method is likelier than one made up of the best angles, unless clearly worse
const OTHER_RULE = 0.3; // a change smaller than rounding explains is no reason to leave the usual one
const OTHER_COUNTRY = 0.02;

export function fit(m: MasjidFacts): Fit {
  const place = placeOf(m);
  const { ramadanIsha: _notASetting, ...rest } = m.choices;
  const chosen = Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined)) as Partial<CalcSettings>;
  const usual = suggestMethod(m.country).suggestion;
  const start: CalcSettings = {
    ...settingsFor((chosen.method as MethodId | undefined) ?? usual, { asr: 'standard', highLatitude: 'middle_of_night', polar: 'unresolved' }),
    ...chosen,
  };
  const consistent = Object.fromEntries(EVENTS.map((e) => [e, true])) as Fit['consistent'];
  if (m.follows) return { settings: followed(m, m.follows), version: FIT_VERSION, offsetsSec: [], consistent };
  const days = place ? learnable(m).map((d) => ({ date: d.date, saved: savedInstants(d, m.timezone) })) : [];
  if (!place || days.length === 0) return { settings: start, version: FIT_VERSION, offsetsSec: [], consistent };

  const step = Math.max(1, (days.length - 1) / (SAMPLE_DAYS - 1));
  const sample = Array.from({ length: Math.min(days.length, SAMPLE_DAYS) }, (_, i) => days[Math.round(i * step)]!);
  const run = (settings: CalcSettings) => sample.map((d) => sunTimes(m, place, settings, d.date));
  const minus = (e: AdhanEvent, times: (number | null)[]) =>
    times.map((t, i) => (t === null || sample[i]!.saved[e] === null ? null : (sample[i]!.saved[e] - t) / MINUTE));
  const pick = (e: AdhanEvent, times: Instants[]) => minus(e, times.map((t) => t[e]));

  // The method "custom" has no minutes or seasonal rules of its own, so it shows what each angle alone gives.
  const bare: CalcSettings = { ...start, ...settingsFor('custom', { asr: 'standard', highLatitude: 'middle_of_night', polar: start.polar }) };
  const seen = new Map<number, Instants[]>();
  const atAngle = (angle: number) => {
    let times = seen.get(angle);
    if (!times) seen.set(angle, (times = run({ ...bare, fajrAngle: angle, isha: { mode: 'angle', angle } })));
    return times;
  };
  if (!chosen.polar && atAngle(18).some((t) => t.sunrise === null || t.maghrib === null)) {
    // The masjid does have times on dates without a sunrise or sunset: take the rule closest to them.
    const daylight = (polar: CalcSettings['polar']) => {
      const times = run({ ...bare, polar });
      const missing = times.filter((t) => t.sunrise === null || t.maghrib === null).length;
      return missing * 1000 + ['sunrise', 'dhuhr', 'maghrib'].reduce((sum, e) => sum + misfit(pick(e as AdhanEvent, times), 1), 0);
    };
    bare.polar = start.polar = best(POLAR, daylight).item;
    seen.clear();
  }
  const plain = atAngle(18);
  if (!chosen.asr) {
    start.asr = best(['standard', 'hanafi'] as const, (asr) => misfit(pick('asr', asr === 'standard' ? plain : run({ ...bare, asr })), 0.5)).item;
  }

  // Middle of the night is the widest limit, so the narrower rules follow from it without calculating again.
  const night = plain.map((t) => (t.sunrise === null || t.maghrib === null ? null : 1440 * MINUTE - (t.maghrib - t.sunrise)));
  const share = (rule: CalcSettings['highLatitude'], angle: number) =>
    rule === 'middle_of_night' ? 1 / 2 : rule === 'seventh_of_night' ? 1 / 7 : angle / 60;
  const fajrAt = (angle: number, rule: CalcSettings['highLatitude']) => misfit(minus('fajr', atAngle(angle).map((t, i) =>
    t.fajr === null || night[i] == null ? t.fajr : Math.max(t.fajr, t.sunrise! - night[i] * share(rule, angle)))));
  const ishaAt = (isha: CalcSettings['isha'], rule: CalcSettings['highLatitude'], method = 'custom') => misfit(minus('isha', isha.mode === 'interval'
    ? plain.map((t, i) => (t.maghrib === null ? null : t.maghrib + isha.minutes * MINUTE + ramadanIshaExtra(m, method, sample[i]!.date)))
    : atAngle(isha.angle).map((t, i) =>
      t.isha === null || night[i] == null ? t.isha : Math.min(t.isha, t.maghrib! + night[i] * share(rule, isha.angle)))));

  const options: { settings: CalcSettings; cost: number }[] = [];
  for (const highLatitude of chosen.highLatitude ? [chosen.highLatitude] : RULES) {
    const extra = highLatitude === start.highLatitude ? 0 : OTHER_RULE;
    for (const method of METHODS) {
      if (chosen.method ? method.id !== chosen.method : method.id === 'custom') continue;
      const settings: CalcSettings = { ...start, method: method.id, fajrAngle: method.fajrAngle, isha: method.isha, highLatitude, ...chosen };
      // Moonsighting has its own seasonal rules in place of ours, and Tehran's Maghrib is an angle.
      const seasonal = method.id === 'moonsighting_committee';
      if (seasonal && extra) continue;
      const own = seasonal || method.id === 'tehran' ? run(settings) : null;
      const twilight = seasonal
        ? misfit(pick('fajr', own!)) + misfit(pick('isha', own!))
        : fajrAt(settings.fajrAngle, highLatitude) + ishaAt(settings.isha, highLatitude, method.id);
      // The minutes a method adds, such as Dubai's 3 after sunset, are a hint and no more.
      const minutes = (['sunrise', 'dhuhr', 'maghrib'] as const).reduce((sum, e) => sum + 0.02 * misfit(own ? pick(e, own)
        : pick(e, plain).map((x) => (x === null ? null : x - (method.minutes[e] ?? 0))), 1), 0);
      options.push({ settings, cost: twilight + minutes + extra + (method.id === usual ? 0 : OTHER_COUNTRY) });
    }
    if (chosen.method) continue;
    const fajr = chosen.fajrAngle ? { item: chosen.fajrAngle, cost: fajrAt(chosen.fajrAngle, highLatitude) }
      : best(sample.some((d) => d.saved.fajr !== null) ? ANGLES : [start.fajrAngle], (a) => fajrAt(a, highLatitude));
    const intervals = sample.map((d) => (d.saved.isha === null || d.saved.maghrib === null ? null : d.saved.isha - d.saved.maghrib)).filter((x) => x !== null);
    const usualGap = [...intervals].sort((a, b) => a - b)[intervals.length >> 1];
    const isha = chosen.isha ? { item: chosen.isha, cost: ishaAt(chosen.isha, highLatitude) } : best<CalcSettings['isha']>(
      intervals.length === 0 ? [start.isha] : [
        ...ANGLES.map((angle) => ({ mode: 'angle' as const, angle })),
        ...(intervals.length >= INTERVAL_DAYS ? [{ mode: 'interval' as const, minutes: Math.max(1, Math.min(300, Math.round(usualGap! / MINUTE / 5) * 5)) }] : []),
      ], (i) => ishaAt(i, highLatitude));
    options.push({
      settings: { ...start, method: 'custom', fajrAngle: fajr.item, isha: isha.item, highLatitude, ...chosen },
      cost: fajr.cost + isha.cost + extra + CUSTOM,
    });
  }
  const settings = best(options, (o) => o.cost).item.settings;

  const offsetsSec: Fit['offsetsSec'] = [];
  for (const { date, saved } of days) {
    const sun = sunTimes(m, place, settings, date);
    for (const prayer of EVENTS) {
      if (saved[prayer] !== null && sun[prayer] !== null) offsetsSec.push({ date, prayer, sec: Math.round((saved[prayer] - sun[prayer]) / 1000) });
    }
  }
  for (const e of EVENTS) {
    // A board in 5-minute steps is 2 or 3 minutes out on most dates, even if these few happen to agree.
    const shown = days.map((d) => d.saved[e]).filter((t) => t !== null);
    const coarse = shown.length >= 3 && shown.every((t) => t % (5 * MINUTE) === 0);
    consistent[e] = !coarse && spread(offsetsSec.filter((o) => o.prayer === e).map((o) => o.sec)) <= 120;
  }
  return { settings, version: FIT_VERSION, offsetsSec, consistent };
}

/** From 10 dates up, the tenth furthest out at each end is left out: rounding and a slip or two are not a pattern. */
function spread(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const cut = Math.floor(sorted.length / 10);
  return sorted.length === 0 ? 0 : sorted[sorted.length - 1 - cut]! - sorted[cut]!;
}

/** The first of the cheapest. */
function best<T extends string | number | object>(items: readonly T[], cost: (item: T) => number): { item: T; cost: number } {
  let found = { item: items[0]!, cost: Infinity };
  for (const item of items) {
    const c = cost(item);
    if (c < found.cost) found = { item, cost: c };
  }
  return found;
}
