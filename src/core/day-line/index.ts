import type { ConfirmedDay, Prayer, WallMinutes } from '../types';
import { zone } from '../zone';

const PRAYERS: readonly Prayer[] = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];

export type DayLineField = Prayer | 'sunrise' | 'khutbah' | 'jumuahSalah';

/** One row of the day line, placed at its Adhan, or at its own time where there is no Adhan. */
export interface DayLineRow {
  field: DayLineField;
  at: WallMinutes;
  iqama?: WallMinutes;
  /** The Adhan or Sunrise time is the app's own, not the masjid's. */
  estimated: boolean;
}

/** Everything saved for a day, in time order. The Friday times only on a Friday. Two at the same minute keep the order of the board. */
export function dayRows(day: ConfirmedDay): DayLineRow[] {
  const rows: DayLineRow[] = PRAYERS.map((p) => ({ field: p, at: day.adhan[p], iqama: day.iqama[p], estimated: day.estimatedAdhans.includes(p) }));
  rows.push({ field: 'sunrise', at: day.adhan.sunrise, estimated: day.estimatedAdhans.includes('sunrise') });
  if (zone.isFriday(day.date)) {
    for (const field of ['khutbah', 'jumuahSalah'] as const) {
      const at = day[field];
      if (at !== undefined) rows.push({ field, at, estimated: false });
    }
  }
  return rows.sort((a, b) => a.at - b.at);
}

/** The least height of an hour is 30. Below that the page scrolls instead. */
export const LEAST_SCALE = 0.5;
/** Before the first row and after the last the runner is not to scale. The light goes no further than this beyond them. */
export const TAIL = 22;

export interface DayScale {
  /** Points per minute, wherever the rows are not pushed apart. */
  scale: number;
  /** Where each row goes, by its own number. Never look a row up by its time: two can share a minute. */
  rows: number[];
  /** From the first row to the last. */
  height: number;
  /** Where a time falls between the rows. */
  at: (time: WallMinutes) => number;
}

/**
 * One scale for a whole day, chosen so that the day fills `height`. Two rows are never closer than the first of them
 * needs: where they would be, that stretch is drawn taller, and everything placed with `at` stretches with it.
 * `times` is in order, and `needs[i]` is the room row i takes above row i + 1.
 */
export function dayScale(times: readonly WallMinutes[], needs: readonly number[], height: number): DayScale {
  const gaps = times.slice(1).map((time, i) => time - times[i]!);
  const step = (i: number, scale: number) => Math.max(needs[i]!, gaps[i]! * scale);
  const total = (scale: number) => gaps.reduce((sum, _, i) => sum + step(i, scale), 0);

  let scale = LEAST_SCALE;
  const span = gaps.reduce((sum, gap) => sum + gap, 0);
  if (span > 0 && total(scale) < height) {
    // The total only grows with the scale, and at this upper end it is already past the height.
    let low = scale;
    let high = Math.max(scale, height / span) + 1;
    for (let i = 0; i < 40; i++) {
      scale = (low + high) / 2;
      if (total(scale) < height) low = scale;
      else high = scale;
    }
  }

  const rows: number[] = [];
  times.forEach((_, i) => rows.push(i === 0 ? 0 : rows[i - 1]! + step(i - 1, scale)));
  const last = times.length - 1;
  const end = rows[last] ?? 0;
  return {
    scale, rows, height: end,
    at: (time) => {
      if (last < 0) return 0;
      if (time <= times[0]!) return Math.max(-TAIL, (time - times[0]!) * scale);
      if (time >= times[last]!) return end + Math.min(TAIL, (time - times[last]!) * scale);
      const i = times.findIndex((_, n) => time < times[n + 1]!);
      return rows[i]! + ((time - times[i]!) / gaps[i]!) * (rows[i + 1]! - rows[i]!);
    },
  };
}

export interface HourBlock {
  top: number;
  height: number;
  /** The clock hour it starts at. Null for the stretch before the first whole hour. */
  hour: number | null;
}

/** The hours between the first and last rows, each as tall as the scale draws it. `above` and `below` are the unscaled ends. */
export function hourBlocks(times: readonly WallMinutes[], scale: DayScale, above: number, below: number): HourBlock[] {
  const first = times[0];
  const last = times[times.length - 1];
  if (first === undefined || last === undefined) return [];
  const hours: number[] = [];
  for (let hour = Math.ceil(first / 60); hour * 60 <= last; hour++) hours.push(hour);
  const edges = [-above, ...hours.map((hour) => scale.at(hour * 60)), scale.height + below];
  return edges.slice(1).map((edge, i) => ({ top: edges[i]!, height: edge - edges[i]!, hour: i === 0 ? null : hours[i - 1]! }));
}
