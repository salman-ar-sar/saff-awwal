import type {
  AdhanEvent, EpochMs, Issue, IssueCode, PartialTimes, Prayer, ServiceDate, ValidationInput, Validator, WallMinutes,
} from '../types';
import { LONGEST_NIGHT_GAP } from '../time';
import { offsetMinutes, zone } from '../zone/zone';

const ORDER: readonly AdhanEvent[] = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'];
const PRAYERS: readonly Prayer[] = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
const NEXT: Record<Prayer, AdhanEvent | null> = { fajr: 'sunrise', dhuhr: 'asr', asr: 'maghrib', maghrib: 'isha', isha: null };
const MAX_GAP = 90;
const MAX_JUMP = 15;

const LAST_MINUTE = 2159; // noon on the next date, the database's own limit

const isWall = (at: unknown, high: number): at is WallMinutes => Number.isInteger(at) && (at as number) >= 0 && (at as number) <= high;

/** Every usable time under its field name (fajr, fajrIqama, khutbah...). Anything that is not a time of the day is absent. */
function wallsOf(t: PartialTimes): Map<string, WallMinutes> {
  const out = new Map<string, WallMinutes>();
  const put = (field: string, at: WallMinutes | null | undefined) => {
    if (isWall(at, LAST_MINUTE)) out.set(field, at);
  };
  for (const e of ORDER) put(e, t.adhan?.[e]);
  for (const p of PRAYERS) put(`${p}Iqama`, t.iqama?.[p]);
  put('khutbah', t.khutbah);
  put('jumuahSalah', t.jumuahSalah);
  return out;
}
const instantsOf = (date: ServiceDate, walls: Map<string, WallMinutes>, tz: string) =>
  new Map<string, EpochMs>([...walls].map(([field, at]) => [field, zone.toInstant(date, at, tz)]));

/** Real minutes from one time to a later one on the same service date, for "+20m". Negative if it is earlier. */
export function gapMinutes(date: ServiceDate, tz: string, from: WallMinutes, to: WallMinutes): number {
  return (zone.toInstant(date, to, tz) - zone.toInstant(date, from, tz)) / 60_000;
}

/** What the clock shows 24 hours after a time, clock changes included. The best guess at the next Fajr from this one. */
export function dayLater(date: ServiceDate, tz: string, at: WallMinutes): WallMinutes {
  return zone.toWall(date, zone.toInstant(date, at, tz) + 86_400_000, tz);
}

export const validator: Validator = {
  /** Blocking issues first, each group in the order of the day. */
  check({ date, tz, draft, nearest, calculated, nextFajr }: ValidationInput): Issue[] {
    const issues: Issue[] = [];
    const add = (severity: Issue['severity'], code: IssueCode, field: string, params?: Issue['params']) =>
      issues.push(params ? { code, severity, field, params } : { code, severity, field });
    // Compared as instants, so clock-change nights are measured in real minutes.
    const wall = wallsOf(draft);
    const at = instantsOf(date, wall, tz);
    const minutes = (from: EpochMs, to: EpochMs) => (to - from) / 60_000;
    /**
     * Minutes `field` falls short of `from`, or a negative number. A skipped hour can make a time read earlier but
     * happen later, or the reverse. Neither is a usable board, and the database refuses the first.
     */
    const short = (from: string, field: string) =>
      Math.max(minutes(at.get(field)!, at.get(from)!), wall.get(from)! - wall.get(field)!);

    let previous: AdhanEvent | null = null;
    for (const e of ORDER) {
      if (!at.has(e)) {
        add('block', 'missing_adhan', e);
        continue;
      }
      if (previous && short(previous, e) >= 0) add('block', 'out_of_order', e, { after: previous });
      previous = e;
    }

    for (const [e, before] of [['maghrib', 'asr'], ['isha', 'maghrib']] as const) {
      if ((wall.get(e) ?? 0) < 1440 || !at.has(before)) continue;
      const gap = minutes(at.get(before)!, at.get(e)!);
      if (gap > LONGEST_NIGHT_GAP[e]) add('warn', 'gap_over_90', e, { minutes: gap, from: before });
    }

    const nextFajrAt = !isWall(nextFajr, 2879) ? undefined : zone.toInstant(date, nextFajr, tz);
    for (const p of PRAYERS) {
      const adhan = at.get(p);
      const iqama = at.get(`${p}Iqama`);
      if (iqama === undefined) continue;
      if (adhan !== undefined) {
        const gap = minutes(adhan, iqama);
        const early = short(p, `${p}Iqama`);
        if (early > 0) add('block', 'iqama_before_adhan', `${p}Iqama`, { minutes: early });
        if (gap > MAX_GAP) add('warn', 'gap_over_90', `${p}Iqama`, { minutes: gap });
      }
      const next = NEXT[p];
      const nextAt = next ? at.get(next) : nextFajrAt;
      if (nextAt !== undefined && iqama >= nextAt) add('warn', 'iqama_after_next_adhan', `${p}Iqama`, { next: next ?? 'nextFajr' });
    }

    if (wall.has('khutbah') && wall.has('jumuahSalah') && short('khutbah', 'jumuahSalah') > 0) {
      add('block', 'salah_before_khutbah', 'jumuahSalah', { minutes: short('khutbah', 'jumuahSalah') });
    }
    const jumuah = wall.has('khutbah') ? 'khutbah' : 'jumuahSalah';
    if (wall.has(jumuah) && wall.has('dhuhr') && short('dhuhr', jumuah) > 0) add('warn', 'out_of_order', jumuah, { before: 'dhuhr' });

    if (nearest) {
      const nearWall = wallsOf(nearest);
      const nearAt = instantsOf(nearest.date, nearWall, tz);
      const estimated: readonly string[] = nearest.estimatedAdhans; // the app's own guess: nothing to compare with

      const [khutbah, nearKhutbah] = [wall.get('khutbah'), nearWall.get('khutbah')];
      if (khutbah !== undefined && nearKhutbah !== undefined) {
        // A fixed clock time. After a clock change some masjids keep it and some move it with the sun: both are usual.
        const moved = khutbah - nearKhutbah;
        const clocks = offsetMinutes(at.get('khutbah')!, tz) - offsetMinutes(nearAt.get('khutbah')!, tz);
        const jump = Math.min(Math.abs(moved), Math.abs(moved - clocks));
        if (jump > MAX_JUMP) add('warn', 'jump_over_15', 'khutbah', { minutes: jump, date: nearest.date });
      }
      for (const p of PRAYERS) {
        const [adhan, iqama, nearAdhan, nearIqama] = [at.get(p), at.get(`${p}Iqama`), nearAt.get(p), nearAt.get(`${p}Iqama`)];
        if (adhan === undefined || iqama === undefined || nearAdhan === undefined || nearIqama === undefined || estimated.includes(p)) continue;
        const change = Math.abs(minutes(adhan, iqama) - minutes(nearAdhan, nearIqama));
        if (change > MAX_JUMP) add('warn', 'jump_over_15', `${p}Iqama`, { minutes: change, date: nearest.date, of: 'gap' });
      }

      const calc = instantsOf(date, wallsOf(calculated.draftDate), tz);
      const nearCalc = instantsOf(nearest.date, wallsOf(calculated.nearestDate ?? {}), tz);
      for (const [field, t] of at) {
        if (estimated.includes(field)) continue;
        const [c, n, nc] = [calc.get(field), nearAt.get(field), nearCalc.get(field)];
        if (c === undefined || n === undefined || nc === undefined) continue; // no calculation for this field
        const jump = Math.abs(minutes(c, t) - minutes(nc, n));
        if (jump > MAX_JUMP) add('warn', 'jump_over_15', field, { minutes: jump, date: nearest.date });
      }
    }
    return [...issues.filter((i) => i.severity === 'block'), ...issues.filter((i) => i.severity === 'warn')];
  },
};
