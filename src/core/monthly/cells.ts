import type { Box, MonthlyCell, MonthlyField, MonthlyIssueCode, ServiceDate, WallMinutes } from '../types';
import { dateFields } from '../zone/zone';
import type { Column, Row, Table } from './layout';
import { isIqama, minutesOf, prayerOf } from './meaning';
import { median, type Item } from './straighten';
import { clockOf, dayOf, isDitto, isPlaceholder, latin, letters, offsetOf, wordOf, type Clock } from './text';

/** Below this an engine's own confidence counts as "not sure". */
const SURE = 0.5;
export type Draft = MonthlyCell & { weak: boolean; why: MonthlyIssueCode | null };
export type Fields = Partial<Record<MonthlyField, Draft[]>>;

const doubt = (c: Draft, why: MonthlyIssueCode | null = null) => {
  if (c.status === 'read') c.status = 'unsure';
  c.at = null;
  c.why ??= why;
};

export function boxAt(t: Table, u: number, row: Row, width: number): Box {
  const corners = [[u - width / 2, row.top], [u + width / 2, row.top], [u + width / 2, row.bottom], [u - width / 2, row.bottom]].map(([a, b]) => t.flat.toPhoto(a!, b!));
  const cut = (n: number) => Math.min(1, Math.max(0, n));
  const xs = corners.map((c) => cut(c.x)), ys = corners.map((c) => cut(c.y));
  return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
}

/** A line across the table such as "Iqamah change from 14 Jul: Fajr 5:15, Isha 9:45". */
interface Change { row: number; clear: boolean; times: Map<string, { clock: Clock; box: Box }> }
function changesOf(t: Table, dates: (ServiceDate | null)[]): Change[] {
  return t.between.flatMap((line) => {
    if (!line.some((i) => wordOf(i.text) === 'iqama' || /chang/.test(letters(i.text)))) return [];
    const row = t.rows.findIndex((r) => r.v > line[0]!.v);
    if (row < 0) return [];
    const times: Change['times'] = new Map();
    let prayer: string | null = null, day: number | null = null;
    for (const i of line) {
      const w = wordOf(i.text), clock = clockOf(i.text);
      if (w && ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'].includes(w)) prayer = w;
      else if (dayOf(i.text) !== null && !times.size) day ??= dayOf(i.text);
      else if (clock && prayer) {
        if (!clock.repaired) times.set(`${prayer}Iqama`, { clock, box: i.box });
        prayer = null;
      }
    }
    const date = dates[row];
    return [{ row, times, clear: times.size > 0 && date != null && (day === null || day === dateFields(date).day) }];
  });
}

type Mark = { kind: 'time'; item: Item; clock: Clock } | { kind: 'offset'; n: number; item: Item } | { kind: 'ditto' | 'placeholder' | 'nothing' | 'words' | 'mixed' };

function markOf(items: Item[]): Mark {
  // Upside-down readings are never trusted: 6:59 comes out as 65:9, but 10:01 would look fine.
  const good = items.filter((i) => i.text && Math.abs(i.turn) < 150);
  const times = good.map((item) => ({ item, clock: clockOf(item.text) })).filter((x): x is { item: Item; clock: Clock } => x.clock !== null);
  const again = times.filter((x) => x.item.crop);
  const page = times.filter((x) => !x.item.crop);
  const same = (a: Clock, b: Clock) => a.hour === b.hour && a.minute === b.minute;
  if (times.length) {
    const first = again[0] ?? page[0]!;
    if (times.some((x) => !same(x.clock, first.clock) && !(again.length && x.clock.repaired))) return { kind: 'mixed' };
    return { kind: 'time', ...(page.find((x) => !x.clock.repaired && same(x.clock, first.clock)) ?? first) };
  }
  const text = good.map((i) => i.text).join(' ');
  const n = offsetOf(text);
  if (n !== null) return { kind: 'offset', n, item: good[0]! };
  if (!text) return { kind: 'nothing' };
  if (good.every((i) => isPlaceholder(i.text))) return { kind: 'placeholder' };
  if (good.every((i) => isDitto(i.text))) return { kind: 'ditto' };
  return { kind: 'words' };
}

const height = (r: Row) => r.bottom - r.top;
export const inRow = (r: Row, i: Item) => Math.abs(i.v - r.v) < height(r) * 0.4;

/** What each day's cell in one column says. */
export function readColumn(t: Table, column: Column, meaning: MonthlyField, dates: (ServiceDate | null)[], adhan: Draft[] | undefined): Draft[] {
  const width = t.time.w * 1.35;
  const blank = (r: Row): Draft => ({ text: null, status: 'unsure', confidence: 0, box: boxAt(t, column.u, r, width), at: null, page: t.page, carried: null, offset: null, recheck: false, weak: false, why: null });
  const cells = t.rows.map(blank);
  const marks = t.rows.map((r) => markOf(column.items.filter((i) => inRow(r, i))));
  const put = (n: number, m: Extract<Mark, { kind: 'time' | 'offset' }>, carried: MonthlyCell['carried']) => {
    const c = cells[n]!;
    [c.text, c.confidence, c.box, c.carried] = [m.item.text, m.item.confidence, m.item.crop ? c.box : m.item.box, carried];
    const base = m.kind === 'offset' ? adhan?.[n] : undefined;
    const at = m.kind === 'time' ? minutesOf(m.clock, meaning) : base?.status === 'read' && base.at !== null ? base.at + m.n : null;
    c.at = at;
    c.status = at !== null && m.item.confidence >= SURE ? 'read' : 'unsure';
    if (m.kind === 'offset') c.offset = m.n;
    else {
      c.weak = m.clock.repaired;
      if (at === null) c.why = 'not_this_prayer';
    }
    if (c.status !== 'read') c.at = null;
  };

  const dittos = marks.filter((m) => m.kind === 'ditto').length;
  /** Looked at twice, and nothing in it is as tall as a time. */
  const empty = (n: number) => {
    const here = column.items.filter((i) => inRow(t.rows[n]!, i));
    return here.some((i) => i.crop) && here.every((i) => clockOf(i.text) === null && (i.crop ? i.ink !== null && i.ink < t.time.h * 0.6 : i.text.length <= 2));
  };
  const carries = isIqama(meaning) || meaning === 'khutbah' || meaning === 'jumuahSalah';
  const spans = carries && !column.dense && dittos < 3 ? spansOf(t, column, empty) : null;
  if (spans) {
    for (const s of spans) for (let n = s.from; n <= s.to; n++) if (s.mark) put(n, s.mark, s.from === s.to ? null : 'merged');
    return cells;
  }

  marks.forEach((m, n) => {
    if (m.kind === 'time' || m.kind === 'offset') put(n, m, null);
    else if (m.kind === 'placeholder') cells[n]!.status = 'placeholder';
    else if (m.kind === 'mixed') cells[n]!.text = null;
  });
  const next = (n: number) => dates[n] != null && dates[n - 1] != null && Math.round(t.rows[n]!.at - t.rows[n - 1]!.at) >= 1 && dayGap(dates[n - 1]!, dates[n]!) === 1;
  const filled = marks.filter((m) => m.kind === 'ditto' || m.kind === 'nothing').length;
  if (dittos < 3 && (!carries || column.dense || filled < t.rows.length * 0.5)) return cells;

  // Times only on the days they start, with ditto marks or blanks below. A cell where nothing was read could hide a new
  // time, so it only counts once a second look shows that whatever is there is too small to be one.
  const centred = column.items.filter((i) => clockOf(i.text) && Math.abs(i.turn) < 25).every((i) => t.rows.some((r) => Math.abs(i.v - r.v) < height(r) * 0.25));
  // The same time printed again below marks or blanks: they do not mean "as above" here, but "none that day".
  const own = marks.flatMap((m, n) => (m.kind === 'time' ? [{ n, at: m.clock.hour * 60 + m.clock.minute }] : []));
  if (!own.length || own.some((o, i) => i && o.n > own[i - 1]!.n + 1 && o.at === own[i - 1]!.at)) return cells;
  if (!centred || (dittos < 3 && (marks[0]!.kind !== 'time' || marks.some((m) => m.kind === 'words')))) return cells;
  const changes = changesOf(t, dates);
  let last: Extract<Mark, { kind: 'time' }> | null = null;
  const usual: MonthlyCell['carried'] = dittos >= 3 ? 'ditto' : 'blank';
  let how: MonthlyCell['carried'] = usual;
  marks.forEach((m, n) => {
    if (n && !next(n)) last = null;
    const change = changes.find((c) => c.row === n);
    const said = change?.times.get(meaning);
    if (m.kind === 'time') {
      [last, how] = [m, usual];
      if (said && change!.clear && (said.clock.hour !== m.clock.hour || said.clock.minute !== m.clock.minute)) {
        doubt(cells[n]!, 'odd_iqama');
        last = null;
      }
    } else if (change) {
      if (!change.clear) last = null;
      else if (said) {
        [last, how] = [{ kind: 'time', clock: said.clock, item: { ...t.between.flat().find((i) => i.box === said.box)!, crop: false } }, 'change'];
        put(n, last, how);
      } else if (last) put(n, last, how);
    } else if (last && (m.kind === 'ditto' || empty(n))) put(n, last, how);
    else if (m.kind !== 'placeholder') last = null;
  });
  return cells;
}

const dayGap = (a: ServiceDate, b: ServiceDate) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

interface Span { from: number; to: number; mark: Extract<Mark, { kind: 'time' | 'offset' }> | null }

/**
 * Cells that span days print their time in the middle. So the first one's end follows from its middle, then the
 * second's, and the last has to end exactly at the last row. The days without print must also be seen to be empty: an
 * engine that misses the first and last of three times leaves the middle one looking like the whole month's.
 */
function spansOf(t: Table, column: Column, empty: (row: number) => boolean): Span[] | null {
  const rows = t.rows;
  const place = (v: number) => {
    const n = Math.min(rows.length - 2, Math.max(0, rows.findIndex((r) => r.v > v) - 1 + (v > rows[rows.length - 1]!.v ? rows.length : 0)));
    const [a, b] = [rows[n]!, rows[n + 1]!];
    return a.at + ((v - a.v) / (b.v - a.v)) * (b.at - a.at);
  };
  const seen = column.items.filter((i) => i.text && !i.crop && Math.abs(i.turn) < 150 && !isDitto(i.text)).sort((a, b) => a.v - b.v);
  const pieces: { items: Item[]; time: boolean }[] = [];
  const pitch = median(rows.map(height));
  for (const i of seen) {
    const time = clockOf(i.text) !== null, last = pieces[pieces.length - 1];
    if (!time && last && !last.time && i.v - last.items[last.items.length - 1]!.v < pitch * 1.8) last.items.push(i);
    else pieces.push({ items: [i], time });
  }
  if (!pieces.length) return null;
  const tall = (i: Item) => (Math.abs(i.turn) > 45 ? i.w : i.h) / 2;
  if (!rows.every((r, n) => seen.some((i) => Math.abs(i.v - r.v) < tall(i) + height(r) * 0.5) || empty(n))) return null;
  const spans: Span[] = [];
  let from = 0;
  for (const p of pieces) {
    if (from >= rows.length) return null;
    const vs = p.items.map((i) => i.v);
    const middle = (place(Math.min(...vs)) + place(Math.max(...vs))) / 2;
    let to = -1, off = 0.24;
    for (let n = from; n < rows.length; n++) {
      const miss = Math.abs((rows[from]!.at - 0.5 + rows[n]!.at + 0.5) / 2 - middle);
      if (miss < off) [to, off] = [n, miss];
    }
    // One time for the whole column, a little off centre as sideways print is.
    if (pieces.length === 1 && Math.abs(middle - (rows[0]!.at + rows[rows.length - 1]!.at) / 2) < rows.length * 0.08) to = rows.length - 1;
    if (to < 0) return null;
    const mark = markOf(p.time ? [...p.items, ...column.items.filter((c) => c.crop && c.text && Math.abs(c.v - p.items[0]!.v) < pitch * 0.15)] : p.items);
    const foreign = p.items.map((i) => wordOf(i.text)).some((w) => w && w !== 'begins' && w !== 'iqama' && w !== 'fajr' && offsetOf(p.items.map((i) => i.text).join(' ')) !== null);
    spans.push({ from, to, mark: !foreign && (mark.kind === 'time' || mark.kind === 'offset') ? mark : null });
    from = to + 1;
  }
  return from === rows.length ? spans : null;
}

const ADHANS = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'] as const;
const ORDER: MonthlyField[] = ['fajr', 'fajrIqama', 'sunrise', 'dhuhr', 'dhuhrIqama', 'asr', 'asrIqama', 'maghrib', 'maghribIqama', 'isha', 'ishaIqama'];

/** The line through nearby days that most of them agree on. */
function expected(near: { x: number; y: number }[], x: number): number {
  const slopes = near.flatMap((a, i) => near.slice(i + 1).map((b) => (b.y - a.y) / (b.x - a.x)));
  const m = median(slopes);
  return median(near.map((p) => p.y - m * p.x)) + m * x;
}

/** Marks cells that don't fit the days or prayers around them. Never changes a time. Returns the rows where clocks change. */
export function check(fields: Fields, dates: (ServiceDate | null)[]): number[] {
  const rows = dates.length;
  const value = (f: MonthlyField, n: number) => { const c = fields[f]?.[n]; return c?.status === 'read' ? c.at : null; };

  const jumps: number[] = [];
  const shift = new Array<number>(rows).fill(0);
  for (let n = 1; n < rows; n++) {
    const d = ADHANS.map((f) => [value(f, n - 1), value(f, n)]).filter((p): p is [number, number] => p[0] !== null && p[1] !== null).map(([a, b]) => b - a);
    const by = [60, -60].find((s) => d.length >= 3 && d.filter((x) => Math.abs(x - s) < 8).length > d.length * 0.6) ?? 0;
    if (by) jumps.push(n);
    shift[n] = shift[n - 1]! + by;
  }

  const steady = new Set<string>();
  // An Iqama that moves a little every day, printed without its Adhan, is judged like an Adhan.
  const drifts = (f: MonthlyField) => {
    const at = fields[f]?.map((c) => c.at).filter((v) => v !== null) ?? [];
    return !fields[prayerOf(f) as MonthlyField] && at.length > 10 && at.filter((v) => v % 5 === 0).length < at.length * 0.6;
  };
  const moving = ORDER.filter((f) => !isIqama(f) || drifts(f));
  for (const f of moving) {
    const cells = fields[f];
    if (!cells) continue;
    const points = cells.map((c, x) => ({ x, y: c.status === 'read' && c.at !== null ? c.at - shift[x]! : NaN }));
    const good = points.filter((p) => !Number.isNaN(p.y));
    const verdict = good.map((p) => {
      const before = good.filter((q) => q.x < p.x && !cells[q.x]!.weak && p.x - q.x <= 6).slice(-4), after = good.filter((q) => q.x > p.x && !cells[q.x]!.weak && q.x - p.x <= 6).slice(0, 4);
      const tests: [typeof good, number][] = [[[...before.slice(-3), ...after.slice(0, 3)], 1.1], [before, 1.3], [after, 1.3]];
      // Rounding alone rarely moves a time this far off the line. It may still be right, so it is read once more.
      const [close] = tests;
      if (close![0].length < 5 || Math.abs(expected(close![0], p.x) - p.y) > 0.7) cells[p.x]!.recheck = true;
      return tests.some(([near, limit]) => near.length >= 3 && Math.abs(expected(near, p.x) - p.y) <= limit);
    });
    // Several days misread alike (6:38, 6:36, 6:34 as 6:58, 6:56, 6:54) agree with each other, but not with the month.
    const runs: number[][] = [];
    let last = -1;
    good.forEach((p, i) => {
      if (!verdict[i]) return;
      if (last < 0 || Math.abs(p.y - good[last]!.y) > 3 + 4 * (p.x - good[last]!.x)) runs.push([]);
      runs[runs.length - 1]!.push(i);
      last = i;
    });
    if (runs.length > 1) for (const run of runs) if (run.length < 8) for (const i of run) verdict[i] = false;
    good.forEach((p, i) => { if (verdict[i]) steady.add(`${f}${p.x}`); else doubt(cells[p.x]!, 'jump'); });
  }

  for (const f of ORDER.filter((x) => isIqama(x) && !moving.includes(x))) {
    const cells = fields[f];
    if (!cells) continue;
    const base = prayerOf(f) as (typeof ADHANS)[number];
    const at = cells.map((_, n) => value(f, n)), adhan = cells.map((_, n) => value(base, n));
    const gap = at.map((v, n) => (v === null || adhan[n] === null || adhan[n] === undefined ? null : v - adhan[n]!));
    const printed = at.filter((v, n) => v !== null && !cells[n]!.carried && !cells[n]!.weak);
    const fives = printed.filter((v) => v! % 5 === 0).length > printed.length * 0.8;
    const friday = (n: number) => dates[n] != null && dateFields(dates[n]!).weekday === 5;
    const strong = (n: number) => at[n] != null && !cells[n]!.weak;
    const odd = cells.map((c, n) => {
      if (at[n] === null) return false;
      if (gap[n] !== null && (gap[n]! < 0 || gap[n]! > 180)) return true;
      if (fives && at[n]! % 5) return true;
      if (c.offset !== null) return false;
      if (c.carried || (!c.weak && !fields[f]!.some((o, m) => m !== n && !o.carried && o.at !== null))) return false;
      const near = [n - 2, n - 1, n + 1, n + 2].filter((m) => m >= 0 && m < rows && strong(m));
      // Seen on a neighbouring day, or as long after the Adhan as on a neighbouring day, or a Friday like other Fridays.
      return !near.some((m) => at[m] === at[n] || (gap[n] !== null && gap[m] !== null && !fives && Math.abs(gap[m]! - gap[n]!) <= 1))
        && !cells.some((o, m) => m !== n && o.carried && o.at === at[n] && Math.abs(m - n) <= 2)
        && !(friday(n) && at.some((v, m) => m !== n && v === at[n] && friday(m) && strong(m)));
    });
    // Mostly before its Adhan: the wrong column, not a misread time.
    const before = gap.filter((g) => g !== null && g < 0).length, known = gap.filter((g) => g !== null).length;
    if (known > 3 && before > known * 0.3) {
      cells.forEach((c) => doubt(c, 'not_this_prayer'));
      continue;
    }
    // Printed as always so many minutes after its Adhan: where that breaks, one of the two was misread.
    const gaps = gap.filter((g, n) => g !== null && !cells[n]!.carried), usual = median(gaps as number[]);
    const constant = !fives && gaps.length >= 10 && gaps.filter((g) => g === usual).length >= gaps.length * 0.8;
    odd.forEach((odder, n) => {
      const breaks = constant && gap[n] !== null && gap[n] !== usual;
      if (breaks && fields[base]![n]!.recheck) doubt(fields[base]![n]!, 'odd_iqama');
      if (!odder && !breaks) return;
      const early = gap[n] !== null && gap[n]! < 0;
      if (early && !steady.has(`${base}${n}`)) doubt(fields[base]![n]!, 'iqama_before_adhan');
      doubt(cells[n]!, early ? 'iqama_before_adhan' : 'odd_iqama');
    });
  }

  // Vision swaps ٢ and ٣. Two times in an Iqama column that differ only by that may be one time read two ways.
  const digits = (c: Draft) => (/[٢٣]/.test(c.text ?? '') ? c.text!.replace(/[^٠-٩]/g, '') : null);
  const clockMinutes = (d: string) => { const n = Number(latin(d)); return Math.floor(n / 100) * 60 + (n % 100); };
  for (const cells of ORDER.filter((f) => !moving.includes(f)).map((f) => fields[f] ?? [])) {
    const seen = new Set(cells.filter((c) => c.offset === null).map(digits).filter((d) => d !== null));
    const swapless = (d: string) => d.replace(/٣/g, '٢');
    for (const c of cells) {
      const d = c.status === 'read' && c.offset === null ? digits(c) : null;
      if (d && [...seen].some((o) => swapless(o) === swapless(d) && Math.abs(clockMinutes(o) - clockMinutes(d)) >= 10)) doubt(c, 'odd_iqama');
    }
  }

  // "+5" is only as good as the Adhan it counts from.
  for (const f of ORDER.filter(isIqama)) fields[f]?.forEach((c, n) => { if (c.offset !== null && value(prayerOf(f) as MonthlyField, n) === null) doubt(c); });

  for (let n = 0; n < rows; n++) {
    const line = ORDER.map((f) => ({ f, at: value(f, n) })).filter((x): x is { f: MonthlyField; at: number } => x.at !== null);
    for (let i = 0; i < line.length; i++) for (let j = i + 1; j < line.length; j++) {
      if (line[i]!.at <= line[j]!.at) continue;
      const [a, b] = [line[i]!.f, line[j]!.f];
      for (const f of [a, b]) if (!(steady.has(`${f}${n}`) && isIqama(f === a ? b : a))) doubt(fields[f]![n]!, 'out_of_order');
    }
  }
  return jumps;
}

/** An Iqama printed at the same clock time every day. Friday's Dhuhr is often Jumu'ah, so it doesn't count. */
export function fixedAt(cells: { at: WallMinutes | null; date: ServiceDate }[], skipFriday: boolean): WallMinutes | null {
  const days = cells.filter((c) => !skipFriday || dateFields(c.date).weekday !== 5);
  const seen = days.map((c) => c.at).filter((v): v is number => v !== null);
  return seen.length >= 14 && seen.length >= days.length * 0.8 && seen.every((v) => v === seen[0]) ? seen[0]! : null;
}
