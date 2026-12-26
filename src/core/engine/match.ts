import { METHODS, calculate, suggestMethod, type MethodId } from '../calc';
import type { AdhanEvent, CalcSettings, Follows, IqamaRule, IqamaTarget, MasjidFacts, ServiceDate, WallMinutes } from '../types';
import { zone } from '../zone';
import { EVENTS, MINUTE, followed, nightRuleKnown, placeOf, ramadanIshaExtra } from './sun';

const DATES = 7;
const MOST = 2; // minutes that any printed time may differ from the method, all told
const ROUNDING = 1; // and from one day to the next: a town's coordinates and rounding explain that much, and no more

export interface PrintedDay {
  date: ServiceDate;
  adhan: Partial<Record<AdhanEvent, WallMinutes>>;
  iqama: Partial<Record<IqamaTarget, WallMinutes>>;
}
export interface MethodMatch extends Follows {
  method: MethodId;
  dates: number;
  /** Printed times that the method gives a minute earlier or later. */
  aMinuteOff: Record<AdhanEvent, number>;
  /** Other methods that these dates do not rule out. They may differ in another season. */
  others: MethodId[];
}

const middle = (values: number[]) => [...values].sort((a, b) => a - b)[values.length >> 1]!;
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

/** The published method that gives every one of the printed Adhans, if there is one. Never a near miss. */
export function matchMethod(m: MasjidFacts, days: readonly PrintedDay[]): MethodMatch | null {
  const place = placeOf(m);
  // Sunrise is on some timetables only. A prayer missing from the page could not be checked.
  const printed = EVENTS.filter((e) => days.some((d) => d.adhan[e] !== undefined));
  if (!place || EVENTS.some((e) => e !== 'sunrise' && days.filter((d) => d.adhan[e] !== undefined).length < DATES)) return null;

  const compare = (method: MethodId, asr: CalcSettings['asr']) => {
    const settings = followed(m, { method, asr });
    const differences = Object.fromEntries(EVENTS.map((e) => [e, [] as number[]])) as Record<AdhanEvent, number[]>;
    for (const { date, adhan } of days) {
      const { wall, sunTooHigh } = calculate({ date, ...place, tz: m.timezone, settings });
      for (const e of printed) {
        if (adhan[e] === undefined) continue;
        const at = wall[e];
        if (at === null || (sunTooHigh.includes(e) && !nightRuleKnown(m, method))) return null;
        differences[e].push(adhan[e] - at - (e === 'isha' ? ramadanIshaExtra(m, method, date) / MINUTE : 0));
      }
      // Enough to turn away most methods without calculating the whole month.
      if (printed.some((e) => Math.abs(differences[e].at(-1) ?? 0) > MOST)) return null;
    }
    const minutes = Object.fromEntries(EVENTS.map((e) => [e, printed.includes(e) ? middle(differences[e]) : 0])) as Follows['minutes'];
    const off = (e: AdhanEvent) => differences[e].map((x) => Math.abs(x - minutes[e]));
    if (printed.some((e) => off(e).some((x) => x > ROUNDING))) return null;
    const aMinuteOff = Object.fromEntries(EVENTS.map((e) => [e, sum(off(e))])) as MethodMatch['aMinuteOff'];
    return { method, asr, minutes, aMinuteOff, cost: sum(EVENTS.map((e) => Math.abs(minutes[e]))) + sum(Object.values(aMinuteOff)) / days.length };
  };

  const usual = suggestMethod(m.country).suggestion;
  const found = METHODS.filter(({ id }) => id !== 'custom')
    .flatMap(({ id }) => [compare(id, 'standard') ?? compare(id, 'hanafi')])
    .filter((x) => x !== null)
    .sort((a, b) => a.cost - b.cost || Number(b.method === usual) - Number(a.method === usual));
  if (!found[0]) return null;
  const { cost: _cost, ...best } = found[0];
  return { ...best, dates: days.length, others: found.slice(1).map((x) => x.method) };
}

const TARGETS: readonly IqamaTarget[] = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha', 'khutbah', 'jumuahSalah'];

const WEEK = 7; // dates a clock time or a gap must cover before it is taken for a rule

export interface PrintedIqamas {
  /** One clock time or one gap. Where it changed once, as with the clocks, the latest. */
  rules: Partial<Record<IqamaTarget, IqamaRule>>;
  /** Changes too often, or is printed too rarely, to say what comes after the page. */
  changing: IqamaTarget[];
  /** Printed times that the rules do not give. */
  others: { date: ServiceDate; target: IqamaTarget; at: WallMinutes }[];
}
export function printedIqamas({ timezone }: Pick<MasjidFacts, 'timezone'>, days: readonly PrintedDay[]): PrintedIqamas {
  const out: PrintedIqamas = { rules: {}, changing: [], others: [] };
  const inOrder = [...days].sort((a, b) => (a.date < b.date ? -1 : 1));
  for (const target of TARGETS) {
    const friday = target === 'khutbah' || target === 'jumuahSalah';
    const shown = inOrder.flatMap(({ date, iqama, adhan }) => {
      const at = iqama[target], start = friday ? undefined : adhan[target];
      if (at === undefined) return [];
      const gap = start === undefined ? null : (zone.toInstant(date, at, timezone) - zone.toInstant(date, start, timezone)) / MINUTE;
      return [{ date, target, at, gap }];
    });
    if (shown.length === 0) continue;
    const candidates = [
      ...[...new Set(shown.map((d) => d.at))].map((at) => ({ rule: { kind: 'fixed', at } as IqamaRule, on: shown.filter((d) => d.at === at) })),
      ...[...new Set(shown.map((d) => d.gap))].flatMap((minutes) =>
        (minutes === null || minutes < 0 ? [] : [{ rule: { kind: 'gap', minutes } as IqamaRule, on: shown.filter((d) => d.gap === minutes) }])),
    ].filter(({ on }) => on.length >= (friday ? 2 : WEEK));
    const last = (on: typeof shown) => on[on.length - 1]!.date;
    const found = candidates.sort((a, b) => (last(a.on) === last(b.on) ? b.on.length - a.on.length : last(a.on) < last(b.on) ? 1 : -1))[0];
    const rest = shown.filter((d) => !found?.on.includes(d));
    // One other time is a change of season or an odd day. More of them, and nobody can say which comes next.
    const regular = found !== undefined && new Set(rest.map((d) => d.at)).size <= 1;
    if (regular) out.rules[target] = found.rule;
    else out.changing.push(target);
    out.others.push(...(regular ? rest : shown).map(({ date, at }) => ({ date, target, at })));
  }
  return out;
}
