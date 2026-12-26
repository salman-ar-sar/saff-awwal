import { joinPieces } from './pieces';
import { median, straighten, type Flat, type Item, type RawToken } from './straighten';
import { clockOf, dayOf, isDitto, isPlaceholder, latin, letters, offsetOf, rangeOf, weekdayOf, wordOf } from './text';

export interface PageText { tokens: RawToken[]; width: number; height: number }

export interface Row { v: number; top: number; bottom: number; /** Position in rows, so that perspective doesn't matter. */ at: number }
export interface Column { u: number; items: Item[]; /** Has its own time in most rows. */ dense: boolean }
/** One table: a page may print two months, or two halves of one, side by side. */
export interface Table {
  page: number; flat: Flat; rows: Row[]; columns: Column[];
  /** Day, weekday and Hijri columns. */
  dates: Item[][];
  headings: Item[];
  /** Full-width lines printed between two days. */
  between: Item[][];
  /** Width of a time, and height of the text. */
  time: { w: number; h: number };
  left: number; right: number;
  /** A page with several months has one table for each. The largest is the one read when nobody says which is which. */
  main: boolean;
}

/** Groups along one axis by where most members sit, so a few strays between two columns cannot join them. */
function clusters<T>(items: readonly T[], at: (t: T) => number, radius: number): { at: number; items: T[] }[] {
  let left = [...items].sort((a, b) => at(a) - at(b));
  const found: { at: number; items: T[] }[] = [];
  while (left.length) {
    let best: T[] = [];
    for (let i = 0, j = 0; i < left.length; i++) {
      while (at(left[i]!) - at(left[j]!) > radius) j++;
      if (i - j + 1 > best.length) best = left.slice(j, i + 1);
    }
    const middle = median(best.map(at));
    const own = left.filter((t) => Math.abs(at(t) - middle) <= radius);
    found.push({ at: median(own.map(at)), items: own });
    left = left.filter((t) => !own.includes(t));
  }
  return found.sort((a, b) => a.at - b.at);
}

const upright = (i: Item) => Math.abs(i.turn) < 25;
export const isTime = (i: Item) => clockOf(i.text) !== null;

/** "6:15" + "AM", or a time cut in two, printed as one. */
function joinPeriods(items: Item[]): Item[] {
  const out: Item[] = [];
  const periods = items.filter((i) => /^[ap]\.?m\.?$/i.test(latin(i.text)));
  for (const i of items) {
    if (periods.includes(i)) continue;
    const c = clockOf(i.text);
    const mine = c && !c.period
      ? periods.find((p) => {
          if (Math.abs(p.turn - i.turn) > 20) return false;
          const [dx, dy] = [p.x - i.x, p.y - i.y], a = (i.turn * Math.PI) / 180;
          const ahead = dx * Math.cos(a) + dy * Math.sin(a), aside = dy * Math.cos(a) - dx * Math.sin(a);
          return ahead > 0 && ahead - (i.w + p.w) / 2 < i.h && Math.abs(aside) < i.h * 0.6;
        })
      : undefined;
    if (!mine) out.push(i);
    else {
      // The middle of both: a cell spanning days is measured from there.
      const reach = i.w + mine.w, part = mine.w / 2 / reach; // the pair's middle lies this far from the time's
      const mid = (a: number, b: number) => a + (b - a) * part * (reach / (reach / 2));
      out.push({ ...i, text: `${i.text} ${mine.text}`, w: reach, x: mid(i.x, mine.x), y: mid(i.y, mine.y), u: mid(i.u, mine.u), v: mid(i.v, mine.v) });
    }
  }
  return out;
}

export function tablesOf(page: PageText, number: number): Table[] {
  const flat = straighten(joinPieces(page.tokens, page.width, page.height), page.width, page.height, (t) => clockOf(t) !== null || dayOf(t) !== null || rangeOf(t) !== null || weekdayOf(t) !== null);
  // Second looks are kept apart: they may fill a cell but never move a row or a column the user has confirmed.
  const items = joinPeriods(flat.items.filter((i) => !i.crop));
  flat.items = [...items, ...joinPeriods(flat.items.filter((i) => i.crop))];
  const times = items.filter((i) => upright(i) && isTime(i));
  if (times.length < 20) return [];
  const time = { w: median(times.map((i) => i.w)), h: median(times.map((i) => i.h)) };
  const byColumn = (list: Item[], reach = 0.42) => clusters(list, (i) => i.u, time.w * reach);

  const packed = byColumn(times);
  const most = Math.max(...packed.map((c) => c.items.length));
  const dense = packed.filter((c) => c.items.length >= Math.max(6, most * 0.4));
  // A day column only counts beside the times, not in a wall calendar or the opening hours elsewhere on the page.
  const beside = (c: Group) => c.items.filter((i) => times.some((t) => Math.abs(t.v - i.v) < time.h * 0.7)).length >= c.items.length * 0.6;
  // Its words differ in width, so their middles do not line up as well.
  const days = byColumn(items.filter((i) => upright(i) && weekdayOf(i.text) !== null), 0.65).filter((c) => c.items.length >= Math.min(8, most * 0.4) && beside(c));
  const numbers = byColumn(items.filter((i) => upright(i) && dayOf(i.text) !== null && (clockOf(i.text) === null || clockOf(i.text)!.repaired)))
    .filter((c) => c.items.length >= Math.min(8, most * 0.4) && beside(c) && dense.every((d) => Math.abs(d.at - c.at) > time.w * 0.42));

  const ranges = byColumn(items.filter((i) => upright(i) && rangeOf(i.text) !== null), 0.65).filter((c) => c.items.length >= Math.min(8, most * 0.6) && beside(c));
  const calendar = [...days, ...numbers, ...ranges];

  // Day columns between two sets of times mean two tables side by side.
  const marks = [...dense.map((c) => ({ at: c.at, time: true })), ...calendar.map((c) => ({ at: c.at, time: false }))].sort((a, b) => a.at - b.at);
  const cuts: number[] = [];
  const groups = marks.filter((m, i) => !m.time && (i === 0 || marks[i - 1]!.time)).length;
  const [first, last] = [marks[0], marks[marks.length - 1]];
  if (groups > 1 && first && last && first.time !== last.time) {
    // Days lead the times when reading from the left, and follow them when reading from the right. Cut beside the days:
    // an Iqama column with few printed times may stand at the edge of the other table.
    for (let i = 1; i < marks.length; i++) if (marks[i - 1]!.time !== first.time && marks[i]!.time === first.time) cuts.push(first.time ? marks[i - 1]!.at + time.w * 0.7 : marks[i]!.at - time.w * 0.7);
  }
  const edges = [-Infinity, ...cuts, Infinity];
  return edges.slice(1).flatMap((right, n) => {
    const left = edges[n]!;
    const inside = (c: { at: number }) => c.at > left && c.at < right;
    return tablesDown(number, flat, items.filter((i) => i.u > left && i.u < right), dense.filter(inside), calendar.filter(inside), time, left, right);
  });
}

type Group = { at: number; items: Item[] };

/** The days a table prints, by whichever of its columns has the most. */
export function daysOf(dates: readonly (readonly Item[])[]): Set<number> {
  const sets = dates.map((column) => new Set(column.flatMap((i) => {
    const range = rangeOf(i.text), day = dayOf(i.text);
    return range ? Array.from({ length: range[1] - range[0] + 1 }, (_, n) => range[0] + n) : day === null ? [] : [day];
  })));
  return sets.sort((a, b) => b.size - a.size)[0] ?? new Set();
}

/** The tables below one another in one set of columns: a yearly calendar prints a month under the last. */
function tablesDown(page: number, flat: Flat, items: Item[], dense: Group[], dates: Group[], time: { w: number; h: number }, left: number, right: number): Table[] {
  if (dense.length < 3) return [];
  const steps = dense.flatMap((c) => {
    const v = c.items.map((i) => i.v).sort((a, b) => a - b);
    return v.slice(1).map((x, i) => x - v[i]!);
  });
  const pitch = median(steps.filter((s) => s > time.h * 0.6));
  if (!(pitch > 0)) return [];

  // Rows an engine read upside down still show where the row is. Their text is not used.
  const garbled = items.filter((i) => Math.abs(i.turn) > 150 && /\d/.test(i.text));
  dense = dense.map((c) => ({ at: c.at, items: [...c.items, ...garbled.filter((i) => Math.abs(i.u - c.at) < time.w * 0.42)] }));
  const members = [...dense, ...dates].flatMap((c) => c.items);
  const lines = clusters(members, (i) => i.v, pitch * 0.4).filter((l) => {
    const timesHere = dense.filter((c) => c.items.some((i) => l.items.includes(i))).length;
    const datesHere = dates.filter((c) => c.items.some((i) => l.items.includes(i))).length;
    return timesHere >= Math.max(2, dense.length * (datesHere ? 0.25 : 0.4)) && (dates.length === 0 || datesHere > 0 || timesHere >= Math.max(4, dense.length * 0.5));
  });
  // Parted by a big gap, or by a smaller one where every day column starts again from the 1st.
  const dayAt = (l: (typeof lines)[number], c: Group) => {
    const text = c.items.find((i) => l.items.includes(i))?.text;
    return text === undefined ? null : rangeOf(text) ?? (dayOf(text) === null ? null : [dayOf(text)!, dayOf(text)!] as const);
  };
  const startsAgain = (a: (typeof lines)[number], b: (typeof lines)[number]) => {
    const seen = dates.map((c) => [dayAt(a, c), dayAt(b, c)] as const).filter(([x, y]) => x && y);
    return seen.length > 0 && seen.every(([x, y]) => x![1] >= 28 && y![0] === 1);
  };
  const runs: (typeof lines)[] = [];
  lines.forEach((l, i) => {
    const before = lines[i - 1];
    const gap = before ? l.at - before.at : 0;
    if (!before || gap > pitch * 2.7 || (gap > pitch * 1.4 && startsAgain(before, l))) runs.push([l]);
    else runs[runs.length - 1]!.push(l);
  });
  // Five days to a row leaves six rows in a month.
  const least = dates.some((d) => rangeOf(d.items[0]?.text ?? '')) ? 5 : 7;
  const long = runs.filter((r) => r.length >= least);
  if (!long.length) return [];
  const best = long.reduce((a, b) => (b.length > a.length ? b : a));
  const daysIn = (run: typeof lines) => daysOf(dates.map((d) => d.items.filter((i) => run.some((l) => l.items.includes(i)))));
  const own = daysIn(best);
  // Another month prints the same days again. Anything else below is not a month: opening hours, or notes.
  const months = long.filter((r) => r === best || [...daysIn(r)].filter((d) => own.has(d)).length >= 5);
  return months.map((run) => {
    const above = runs[runs.indexOf(run) - 1];
    return { ...oneTable(page, flat, items, dense, dates, time, left, right, run, pitch, above ? above[above.length - 1]!.at + pitch / 2 : -Infinity), main: run === best };
  });
}

type Line = { at: number; items: Item[] };

function oneTable(page: number, flat: Flat, items: Item[], dense: Group[], dates: Group[], time: { w: number; h: number }, left: number, right: number, best: Line[], pitch: number, ceiling: number): Omit<Table, 'main'> {
  const gaps = best.slice(1).map((l, i) => l.at - best[i]!.at);
  const local = (i: number) => median(gaps.slice(Math.max(0, i - 4), i + 5));
  let at = 0;
  const rows: Row[] = best.map((l, i) => {
    if (i) {
      const steps2 = gaps[i - 1]! / local(i - 1);
      at += Math.abs(steps2 - 1) < 0.2 ? 1 : steps2;
    }
    const half = local(Math.min(i, gaps.length - 1)) / 2;
    return {
      v: l.at, at,
      top: i && gaps[i - 1]! < half * 3 ? l.at - gaps[i - 1]! / 2 : l.at - half,
      bottom: i < gaps.length && gaps[i]! < half * 3 ? l.at + gaps[i]! / 2 : l.at + half,
    };
  });

  const [top, bottom] = [rows[0]!.top, rows[rows.length - 1]!.bottom];
  const body = items.filter((i) => i.v > top && i.v < bottom);
  const onRow = (i: Item) => rows.some((r) => Math.abs(i.v - r.v) < pitch * 0.3);
  // Words between two rows, reaching across several columns.
  const loose = clusters(body.filter((i) => upright(i) && !onRow(i) && rows.every((r) => i.v < r.top || i.v > r.bottom)), (i) => i.v, pitch * 0.4);
  const between = loose.map((l) => l.items.sort((a, b) => a.u - b.u)).filter((l) => l.length >= 3 && l.some((i) => letters(i.text).length > 2));
  const spoken = new Set(between.flat());

  // What is left over: columns whose cells span several days.
  const known = [...dense, ...dates].map((c) => c.at).sort((a, b) => a - b);
  const distance = (u: number) => Math.max(known[0]! - u, u - known[known.length - 1]!, 0);
  const free = body.filter((i) => {
    if (!(isTime(i) || (upright(i) && /^\+/.test(i.text) && offsetOf(i.text) !== null)) || spoken.has(i) || Math.abs(Math.abs(i.turn) - 180) < 45) return false;
    if (clockOf(i.text)?.repaired && upright(i) && dayOf(i.text) !== null) return false;
    return [...dense, ...dates].every((c) => Math.abs(c.at - i.u) > time.w * 0.62) && !inSentence(i, body, time.h);
  });
  // Outwards from the known columns, each within reach of the last: a notice beside the table is not part of it.
  const reach = median(known.slice(1).map((u, i) => u - known[i]!)) * 1.8;
  const sparse: Group[] = [];
  for (const c of clusters(free, (i) => i.u, time.w * 0.42).sort((a, b) => distance(a.at) - distance(b.at))) {
    if ([...known, ...sparse.map((o) => o.at)].some((u) => Math.abs(u - c.at) < reach)) sparse.push(c);
  }
  const columns = [...dense.map((c) => ({ u: c.at, dense: true })), ...sparse.map((c) => ({ u: c.at, dense: c.items.filter(onRow).length >= rows.length * 0.6 }))].sort((a, b) => a.u - b.u);
  const others = dates.map((d) => d.at);
  const owner = (i: Item) => {
    const d = columns.map((c) => Math.abs(c.u - i.u));
    const n = d.indexOf(Math.min(...d));
    const spacing = Math.min(...columns.filter((c) => c !== columns[n]).map((c) => Math.abs(c.u - columns[n]!.u)), ...others.map((o) => Math.abs(o - columns[n]!.u)));
    return d[n]! < spacing * 0.5 && others.every((o) => Math.abs(o - i.u) > d[n]!) ? n : -1;
  };
  const own: Item[][] = columns.map(() => []);
  for (const i of [...body, ...flat.items.filter((c) => c.crop && c.u > left && c.u < right && c.v > top && c.v < bottom)]) {
    const n = spoken.has(i) ? -1 : owner(i);
    if (n >= 0) own[n]!.push(i);
  }
  const span = [Math.min(...columns.map((c) => c.u), ...others) - time.w * 1.5, Math.max(...columns.map((c) => c.u), ...others) + time.w * 1.5];
  return {
    page, flat, rows, time, left, right, between,
    columns: columns.map((c, n) => ({ ...c, items: own[n]! })),
    dates: dates.map((d) => d.items.filter((i) => i.v > top && i.v < bottom)),
    headings: items.filter((i) => i.v < top && i.v > ceiling && i.v > top - Math.max(pitch * 9, time.h * 14) && i.u > span[0]! && i.u < span[1]!),
  };
}

/** A time with words right beside it is part of a sentence, not a cell. */
function inSentence(i: Item, all: Item[], h: number): boolean {
  if (!upright(i)) return false;
  return all.some((o) => o !== i && Math.abs(o.v - i.v) < h * 0.5 && Math.abs(o.u - i.u) - (o.w + i.w) / 2 < h * 0.7 && letters(o.text).length > 2 && !['begins', 'iqama'].includes(wordOf(o.text) ?? '') && !isDitto(o.text) && !isPlaceholder(o.text) && weekdayOf(o.text) === null);
}
