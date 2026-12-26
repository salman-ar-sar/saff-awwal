import type { ServiceDate } from '../types';
import { dateFields, zone } from '../zone/zone';
import type { Table } from './layout';
import { median } from './straighten';
import { dayOf, latin, letters, monthOf, rangeOf, weekdayOf } from './text';

export interface Dated {
  dates: (ServiceDate | null)[];
  /** How many days each row is for, when the page prints ranges such as "01-02". */
  days?: number[];
  /** Points per row, to compare months. */
  score: number;
  problem: 'weekdays_disagree' | 'dates_unclear' | null;
}

export const isMonth = (m: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(m);

/**
 * Lays the rows on the calendar, days in order, by what they print: day numbers and weekdays. One misread number
 * cannot move a row, and the Hijri column loses because its numbers disagree with the weekdays or the month.
 */
export function datesOf(table: Table, month: string): Dated {
  const ranged = rangesOf(table, month);
  if (ranged) return ranged;
  const first = zone.addDays(`${month}-01`, 0);
  const calendar = Array.from({ length: 93 }, (_, i) => zone.addDays(first, i - 31)).map((date) => ({ date, ...dateFields(date) }));
  const target = Number(month.slice(5));
  const near = <T,>(items: Table['dates'][number], v: number, half: number, read: (text: string) => T | null) =>
    items.filter((i) => Math.abs(i.v - v) < half).map((i) => read(i.text)).find((x) => x !== null) ?? null;
  const half = (r: Table['rows'][number]) => (r.bottom - r.top) * 0.4;
  const weekdays = table.rows.map((r) => table.dates.map((c) => near(c, r.v, half(r), weekdayOf)).find((x) => x !== null) ?? null);
  const months = table.rows.map((r) => table.flat.items.filter((i) => !i.crop && i.u > table.left && i.u < table.right && Math.abs(i.v - r.v) < half(r) && table.columns.every((c) => Math.abs(c.u - i.u) > table.time.w * 0.6)).map((i) => monthOf(i.text)).find((x) => x !== null) ?? null);
  const printed = titleMonths(table);
  const numbered = table.dates.filter((c) => !isHijri(table, c)).map((c) => table.rows.map((r) => near(c, r.v, half(r), dayOf))).filter((c) => c.filter((n) => n !== null).length >= table.rows.length * 0.4);

  const lay = (days: (number | null)[]) => {
    const fits = (r: number, c: (typeof calendar)[number]) => {
      const [d, w, m] = [days[r], weekdays[r], months[r]];
      return (d == null ? 0 : d === c.day ? 1 : -0.6) + (w == null ? 0 : w === c.weekday ? 1 : -1) + (m == null ? 0 : m === c.month ? 0.5 : -0.5) + (c.month === target ? 0.3 : 0) - (printed.size && !printed.has(c.month) ? 0.5 : 0);
    };
    let score = calendar.map((c) => fits(0, c));
    const from: number[][] = [];
    for (let r = 1; r < table.rows.length; r++) {
      const jump = Math.max(1, Math.round(table.rows[r]!.at - table.rows[r - 1]!.at));
      const back: number[] = [];
      const next = calendar.map((c, i) => {
        let best = -Infinity, p = -1;
        // A row the reader missed leaves a hole on the page of the same size.
        for (let s = 1; s <= 4 && s <= i; s++) {
          const value = score[i - s]! - (s === 1 ? 0 : s === jump ? 0.3 : 2);
          if (value > best) [best, p] = [value, i - s];
        }
        back.push(p);
        return best + fits(r, c);
      });
      from.push(back);
      score = next;
    }
    const allowed = score.map((s, i) => ({ s, path: trace(from, i) })).filter((e) => e.path);
    allowed.sort((a, b) => b.s - a.s);
    const top = allowed[0];
    if (!top) return null;
    // Another placement nearly as good means the page doesn't settle it.
    const rival = allowed.find((e) => e.path![0] !== top.path![0]);
    return { score: top.s, rival: rival?.s ?? -Infinity, path: top.path!, days };
  };
  const options = (numbered.length ? numbered : [table.rows.map(() => null)]).map(lay).filter((o) => o !== null).sort((a, b) => b.score - a.score);
  const best = options[0];
  const none = (problem: Dated['problem'], score = 0): Dated => ({ dates: table.rows.map(() => null), score, problem });
  if (!best) return none('dates_unclear');
  const rows = table.rows.length;
  const differs = options.find((o) => o.path[0] !== best.path[0]);
  const at = (r: number) => calendar[best.path[r]!]!;
  const said = weekdays.filter((w) => w !== null).length;
  const agree = weekdays.filter((w, r) => w !== null && w === at(r).weekday).length;
  const dayAgree = best.days.filter((d, r) => d !== null && d === at(r).day).length;
  if (said >= rows * 0.4 && agree < said * 0.8) return none('weekdays_disagree', best.score / rows);
  // Every weekday can fit another year's month a day or two along, but then the day numbers don't.
  const numbers = best.days.filter((d) => d !== null).length;
  if (numbers >= 5 && dayAgree < numbers * 0.6) return none('weekdays_disagree', best.score / rows);
  if (agree < rows * 0.4 && dayAgree < rows * 0.6) return none('dates_unclear', best.score / rows);
  // Weekdays alone fit again a week later: it takes several day numbers to rule that out.
  if (best.score - best.rival < 3 || (differs && best.score - differs.score < Math.min(3, rows * 0.15))) return none('dates_unclear', best.score / rows);
  // A row's own evidence, or rows on both sides with exactly as many days between them as rows. At an edge, two rows at most.
  const own = (r: number) => (best.days[r] != null && best.days[r] === at(r).day) || (weekdays[r] != null && weekdays[r] === at(r).weekday);
  const known = table.rows.map((_, r) => r).filter(own);
  const steady = (a: number, b: number) => best.path[b]! - best.path[a]! === b - a && Math.abs(table.rows[b]!.at - table.rows[a]!.at - (b - a)) < 0.5;
  const sure = (r: number) => {
    const a = known.filter((k) => k <= r).pop(), b = known.find((k) => k >= r);
    if (a !== undefined && b !== undefined) return a === b || steady(a, b);
    const k = a ?? b;
    return k !== undefined && Math.abs(k - r) <= 2 && steady(Math.min(k, r), Math.max(k, r));
  };
  return {
    dates: table.rows.map((_, r) => (sure(r) ? at(r).date : null)),
    score: best.score / rows, problem: null,
  };
}

/**
 * Rows for several days each. The ranges must be one length and follow on all the way down: "01-02" is otherwise a day
 * and a month. Null when the page has no such column.
 */
function rangesOf(table: Table, month: string): Dated | null {
  const { rows } = table;
  const length = dateFields(zone.addDays(zone.addDays(`${month}-28`, 4).slice(0, 7) + '-01', -1)).day;
  let refused: Dated | null = null;
  for (const column of table.dates) {
    const u = median(column.map((i) => i.u));
    if (column.filter((i) => rangeOf(i.text)).length < column.length * 0.6 || isHijri(table, column)) continue;
    // The last row may be one day, printed at the edge of the column.
    const read = rows.map((r) => {
      const near = table.flat.items.filter((i) => !i.crop && Math.abs(i.u - u) < table.time.w && Math.abs(i.v - r.v) < (r.bottom - r.top) * 0.4);
      return near.map((i) => rangeOf(i.text)).find((x) => x) ?? near.map((i) => dayOf(i.text)).filter((d) => d !== null).map((d) => [d, d] as const)[0] ?? null;
    });
    const place = rows.map((r) => Math.round(r.at));
    const common = (list: number[]) => [...new Set(list)].sort((a, b) => list.filter((x) => x === b).length - list.filter((x) => x === a).length)[0]!;
    const each = common(read.flatMap((r) => (r && r[1] > r[0] ? [r[1] - r[0] + 1] : [])));
    const start = common(read.flatMap((r, n) => (r ? [r[0] - place[n]! * each] : [])));
    const from = place.map((p) => start + p * each);
    // The month's last row takes what is left: "31", or "26-31" after rows of five.
    const own = read.map((r, n) => r !== null && r[0] === from[n] && (r[1] === from[n]! + each - 1 || (n === rows.length - 1 && r[1] >= 28)));
    const known = own.flatMap((o, n) => (o ? [n] : []));
    if (known.length < rows.length * 0.8) continue;
    const last = Math.max(...known.map((n) => read[n]![1]));
    if (last > length || from[known[0]!]! < 1) {
      refused = { dates: rows.map(() => null), score: 0, problem: 'dates_unclear' }; // this month has no such day
      continue;
    }
    // Between two ranges that were read, or the line right beside one, as long as the month has such days.
    const sure = (n: number) => own[n]! || (from[n]! >= 1 && from[n]! <= length && n >= known[0]! - 1 && n <= known[known.length - 1]! + 1);
    return {
      dates: rows.map((_, n) => (sure(n) ? zone.addDays(`${month}-01`, from[n]! - 1) : null)),
      days: rows.map((_, n) => (own[n] ? read[n]![1] - read[n]![0] + 1 : Math.min(each, length - from[n]! + 1))), score: 2, problem: null,
    };
  }
  return refused;
}

const HIJRI = /^(hijri|islamic|muharram|safar|rabi|jumad|rajab|shaban|ramad|shawwal|dhul|qadah|hijjah|zul|هجري|الهجري|محرم|صفر|ربيع|جمادي|رجب|شعبان|رمضان|شوال|ذو)/;
/** One time in seven the Hijri numbers fit the weekdays of another week, so its heading or month names have to rule it out. */
export function isHijri(table: Table, column: Table['dates'][number]): boolean {
  const u = median(column.map((i) => i.u));
  const [top, bottom] = [table.rows[0]!.top, table.rows[table.rows.length - 1]!.bottom];
  const others = table.dates.filter((d) => d !== column && d.length).map((d) => median(d.map((i) => i.u)));
  return table.flat.items.some((i) => !i.crop && HIJRI.test(letters(i.text)) && Math.abs(i.u - u) < table.time.w * 1.6 && others.every((o) => Math.abs(o - i.u) > Math.abs(u - i.u))
    && ((i.v > top && i.v < bottom) || (table.headings.includes(i) && Math.abs(i.v - top) < table.time.h * 6)));
}

/** Months named right above this table, beside a year or over a day column. "May" in a sentence is neither. */
function titleMonths(table: Table): Set<number> {
  const found = new Set<number>();
  for (const i of table.headings) {
    const m = monthOf(i.text);
    if (m === null) continue;
    const year = table.headings.some((o) => Math.abs(o.v - i.v) < i.h && /20\d\d/.test(latin(o.text)));
    if (year || table.dates.some((d) => d[0] && Math.abs(d[0].u - i.u) < table.time.w * 0.4)) found.add(m);
  }
  return found;
}

function trace(from: number[][], end: number): number[] | null {
  const path = [end];
  for (let r = from.length - 1; r >= 0; r--) {
    const p = from[r]![path[0]!]!;
    if (p < 0) return null;
    path.unshift(p);
  }
  return path;
}
