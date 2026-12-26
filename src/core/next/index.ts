import type { AdhanEvent, EpochMs, Prayer, ResolvedDay, ServiceDate, Timed, WallMinutes } from '../types';

const PRAYERS: readonly Prayer[] = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
const EVENTS: readonly AdhanEvent[] = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'];
const MINUTE = 60_000;

/** The times someone waits for. Sunrise is shown but never led with: nothing is prayed at it. */
export type NextField = Prayer | `${Prayer}Iqama` | 'khutbah' | 'jumuahSalah';
/** Every time a day's table can show. */
export type DayField = NextField | 'sunrise';

export interface Moment {
  /** The service date it belongs to. Isha at 12:20 AM belongs to the evening before. */
  date: ServiceDate;
  field: NextField;
  at: WallMinutes;
  instant: EpochMs;
  /** The app's own time, not the masjid's. */
  estimated: boolean;
}

/** The days around now, by the masjid's calendar. */
export interface DaysAround { yesterday: ResolvedDay; today: ResolvedDay; tomorrow: ResolvedDay }

export type Next =
  | {
      kind: 'next';
      moment: Moment;
      /** The day it belongs to, which is the one to show. */
      day: ResolvedDay;
      when: keyof DaysAround;
      /** Whole minutes left, counting a started one. Never 0: at the minute itself the next one takes over. */
      minutes: number;
      /** Only between an Adhan and its own Iqama, in minutes: how the row fills. */
      filling: { elapsed: number; gap: number } | null;
      /** Prayers that come before it but have no time, as on nights the sun does not get low enough. */
      skips: Prayer[];
    }
  /** There is nothing to lead with, so ask for that date. `day` is today, finished or empty. */
  | { kind: 'ask'; for: 'today' | 'tomorrow'; date: ServiceDate; day: ResolvedDay };

/** Worked out by the app, whichever way. */
export const isGuess = (time: Timed | null): boolean => time?.from.kind === 'estimate' || time?.from.kind === 'calculated';

export function timeOf(day: ResolvedDay, field: DayField): Timed | null {
  if (field === 'khutbah') return day.jumuah?.khutbah ?? null;
  if (field === 'jumuahSalah') return day.jumuah?.salah ?? null;
  if (field in day.adhan) return day.adhan[field as AdhanEvent];
  return day.iqama[field.slice(0, -'Iqama'.length) as Prayer];
}

/** Whether anything is known about a day. A one-day Iqama change alone does not make a day. */
export const hasTimes = (day: ResolvedDay): boolean => EVENTS.some((e) => day.adhan[e] !== null);

/** Everything on one day that can be next, in the order it happens. */
export function moments(day: ResolvedDay): Moment[] {
  const fields: NextField[] = [...PRAYERS.flatMap((p): NextField[] => [p, `${p}Iqama`]), 'khutbah', 'jumuahSalah'];
  const found = fields.flatMap((field) => {
    const time = timeOf(day, field);
    return time ? [{ date: day.date, field, at: time.at, instant: time.instant, estimated: isGuess(time) }] : [];
  });
  // By instant, not by clock: on a clock-change night the two can disagree. Ties keep the order of the board.
  return found.sort((a, b) => a.instant - b.instant);
}

/** What comes next at the masjid. A phone in another timezone changes nothing, because everything is compared as instants. */
export function findNext(days: DaysAround, now: EpochMs): Next {
  const { today, tomorrow } = days;
  // Without today's times, tomorrow's Fajr is not the next prayer. It only looks like it.
  const known = (['yesterday', 'today', 'tomorrow'] as const).filter((w) => hasTimes(days[w]) && (w !== 'tomorrow' || hasTimes(today)));
  const [first] = known
    .flatMap((when) => moments(days[when]).filter((m) => m.instant > now).map((moment) => ({ when, day: days[when], moment })))
    .sort((a, b) => a.moment.instant - b.moment.instant);
  if (!first) {
    return hasTimes(today) ? { kind: 'ask', for: 'tomorrow', date: tomorrow.date, day: today } : { kind: 'ask', for: 'today', date: today.date, day: today };
  }
  const { moment, day, when } = first;
  return {
    kind: 'next', moment, day, when, minutes: Math.ceil((moment.instant - now) / MINUTE),
    filling: fillingOf(moment, day, now), skips: skippedBefore(moment, known.map((w) => days[w]), now),
  };
}

const prayerOf = (field: NextField): Prayer => PRAYERS.find((p) => field.startsWith(p)) ?? 'dhuhr'; // the Friday times

function fillingOf({ field, instant }: Moment, day: ResolvedDay, now: EpochMs) {
  const adhan = field.endsWith('Iqama') ? day.adhan[prayerOf(field)] : null;
  return adhan && adhan.instant <= now && adhan.instant < instant
    ? { elapsed: (now - adhan.instant) / MINUTE, gap: (instant - adhan.instant) / MINUTE } : null;
}

function skippedBefore(moment: Moment, days: ResolvedDay[], now: EpochMs): Prayer[] {
  const line = days.flatMap((d) => EVENTS.map((event) => ({ date: d.date, event, time: d.adhan[event] })));
  const end = line.findIndex((x) => x.date === moment.date && x.event === prayerOf(moment.field));
  const passed = line.map((x) => x.time !== null && x.time.instant <= now).lastIndexOf(true);
  return line.slice(passed + 1, Math.max(passed + 1, end))
    .flatMap(({ event, time }) => (time === null && event !== 'sunrise' ? [event] : []));
}
