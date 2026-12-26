import type { Box, MonthlyField, MonthlyIssue, MonthlyScan, Prayer, ServiceDate } from '../types';
import { zone } from '../zone/zone';
import { boxAt, check, fixedAt, readColumn, type Draft, type Fields } from './cells';
import { datesOf, isHijri, isMonth } from './dates';
import { daysOf, isTime, tablesOf, type PageText, type Table } from './layout';
import { guess, isIqama, minutesOf, type Meaning } from './meaning';
import { median, type Item } from './straighten';
import { clockOf, latin, letters, monthOf, offsetOf, wordOf } from './text';

export type { PageText } from './layout';
export type { RawToken } from './straighten';
export type { Meaning } from './meaning';

export interface ProposedColumn {
  key: string; meaning: Meaning;
  /** 0..1: how much better this reading is than any other. The user confirms it whatever it is. */
  confidence: number;
  /** As printed, from the first, middle and last days. */
  samples: string[];
  heading: string;
  page: number; box: Box;
}
export interface MonthlyGuess {
  columns: ProposedColumn[];
  /** Best first. Empty when the page names no month or, without `today`, no year. */
  months: { month: string; confidence: number }[];
  issues: MonthlyIssue[];
}
/** `asrLater` is the second Asr column (Hanafi), and null is a column to leave out. */
export type ConfirmedColumns = Readonly<Record<string, Meaning>>;

/** One of several months on a photo, such as a yearly calendar with a table for each. */
export interface MonthBlock { key: string; page: number; box: Box; /** Days of the month it prints. */ from: number; to: number }
/** The month of each block, or null for one to leave out. */
export type BlockMonths = Readonly<Record<string, string | null>>;

/** Vision reads Persian 4 as 2 or 3, so a page of Arabic digits is only read when it cannot be Persian or Urdu. */
function digitsProblem(page: PageText): boolean {
  const all = page.tokens.map((t) => t.text).join(' ');
  if (/[۰-۹]/.test(all)) return true;
  const digits = all.replace(/[^٠-٩]/g, '');
  if (digits.length < 20) {
    // A Latin reader turns Arabic digits into letters: "V:EY".
    const garbled = page.tokens.filter((t) => /[A-Za-zÀ-ÿ£][:.]|[:.][A-Za-zÀ-ÿ£•*+-]/.test(t.text)).length;
    return garbled >= 20 && garbled > page.tokens.filter((t) => /\d[:.]\d\d/.test(t.text)).length;
  }
  return (all.match(/[پچژگٹڈڑںےہھۃ]/g)?.length ?? 0) >= 3 || (digits.length >= 80 && (digits.match(/٤/g)?.length ?? 0) < digits.length * 0.02);
}

interface Laid { tables: { table: Table; block: string; keys: string[] }[]; issues: MonthlyIssue[] }

const laidOut = new WeakMap<PageText, Table[]>();
function tablesOn(page: PageText, number: number): Table[] {
  const known = laidOut.get(page);
  if (known && known.every((t) => t.page === number)) return known;
  const tables = tablesOf(page, number);
  laidOut.set(page, tables);
  return tables;
}

/** Tables with the same columns share keys, so two photos of one timetable are confirmed once. */
function lay(pages: readonly PageText[]): Laid {
  const issues: MonthlyIssue[] = [];
  const kinds: { profile: (number | null)[]; id: number }[] = [];
  const tables = pages.flatMap((page, n) => {
    if (digitsProblem(page)) {
      issues.push({ code: 'unsupported_digits', page: n });
      return [];
    }
    const found = tablesOn(page, n);
    if (!found.length) issues.push({ code: 'no_table', page: n });
    let pageKind: (typeof kinds)[number] | undefined;
    return found.map((table) => {
      const profile = table.columns.map((c) => {
        const m = c.items.map((i) => clockOf(i.text)).filter((x) => x !== null).map((x) => (x.hour * 60 + x.minute) % 720);
        return m.length ? median(m) : null;
      });
      const alike = (a: number | null, b: number | null) => a === null || b === null || Math.min(Math.abs(a - b), 720 - Math.abs(a - b)) <= 75;
      // Months one under the other have the same columns, however far the times move over a year.
      const below = found.some((o) => o !== table && !(o.main && table.main) && o.left === table.left && o.columns.length === table.columns.length);
      let kind = (below ? pageKind : undefined) ?? kinds.find((k) => k.profile.length === profile.length && k.profile.every((v, i) => alike(v, profile[i]!)));
      if (!kind) kinds.push((kind = { profile, id: kinds.length }));
      if (below) pageKind = kind;
      return { table, block: `${n}.${found.indexOf(table)}`, keys: table.columns.map((_, i) => `${kind.id}.${i}`) };
    });
  });
  return { tables, issues };
}

const middleOf = (items: readonly Item[]) => median(items.map((i) => i.u));
const printedDays = (table: Table) => daysOf(table.dates.filter((c) => c.length > 0 && !isHijri(table, c)));

/** The months on these photos, in the order they are printed. Empty when there is only one, however many photos it takes. */
export function blocksOf(pages: readonly PageText[]): MonthBlock[] {
  const found = lay(pages).tables.map((t) => ({ ...t, days: printedDays(t.table) }));
  // Two halves of a month share no days, and photos that overlap share a few.
  const several = found.some((a, i) => !a.table.main || found.some((b, j) => j > i && [...a.days].filter((d) => b.days.has(d)).length >= 20));
  if (!several) return [];
  return found.map(({ table, block, days }) => {
    const [top, bottom] = [table.rows[0]!.top, table.rows[table.rows.length - 1]!.bottom];
    const boxes = [...table.columns.flatMap((c) => c.items), ...table.dates.flat()].filter((i) => !i.crop && i.v > top && i.v < bottom).map((i) => i.box);
    const x = Math.min(...boxes.map((b) => b.x)), y = Math.min(...boxes.map((b) => b.y));
    const box = { x, y, w: Math.max(...boxes.map((b) => b.x + b.w)) - x, h: Math.max(...boxes.map((b) => b.y + b.h)) - y };
    const v = table.rows[0]!.v, u = Math.min(...table.columns.map((c) => c.u), ...table.dates.filter((d) => d.length).map(middleOf));
    return { key: block, page: table.page, box, from: Math.min(...days), to: Math.max(...days), at: { u, v } };
  }).sort((a, b) => a.page - b.page || (Math.abs(a.at.u - b.at.u) < 0.05 ? a.at.v - b.at.v : a.at.u - b.at.u)).map(({ at: _at, ...block }) => block);
}

/** A time of day in minutes on a date, by the sun at the masjid. Null when there is none. */
export type SunAt = (date: ServiceDate, event: 'sunrise' | 'dhuhr' | 'maghrib') => number | null;
/**
 * Which months the blocks are, from the sunrise, Dhuhr and sunset printed in them: one month for each block, in order, or
 * the one month of a page without blocks. Months printed together follow each other, which tells December from January
 * where each alone could be either. A calendar made for the next town is a few minutes off all day long, so that much is
 * allowed for. `candidates` are in order. Null unless one answer is clearly the best.
 */
export function monthsBySun(pages: readonly PageText[], sunAt: SunAt, candidates: readonly string[]): string[] | null {
  const { tables } = lay(pages), blocks = blocksOf(pages).map((b) => b.key);
  const groups = blocks.length ? blocks.map((key) => tables.filter((t) => t.block === key)) : [tables.filter((t) => t.table.main)];
  const off = groups.map((group) => candidates.map((month) => group.flatMap(({ table }) => {
    const { dates } = datesOf(table, month);
    return guess(table).flatMap(({ meaning }, c) => {
      if (meaning !== 'sunrise' && meaning !== 'dhuhr' && meaning !== 'maghrib') return [];
      return table.rows.flatMap((row, n) => {
        const item = table.columns[c]!.items.find((i) => !i.crop && isTime(i) && Math.abs(i.v - row.v) < (row.bottom - row.top) * 0.4);
        const at = item ? minutesOf(clockOf(item.text)!, meaning) : null, sun = dates[n] ? sunAt(dates[n]!, meaning) : null;
        return at !== null && sun !== null ? [at - sun] : [];
      });
    });
  })));
  const scores = candidates.slice(0, candidates.length - groups.length + 1).map((_, start) => {
    const each = off.map((byMonth, n) => byMonth[start + n]!), all = each.flat();
    if (each.some((x) => x.length < 10)) return { start, miss: Infinity };
    const shift = Math.max(-12, Math.min(12, median(all)));
    return { start, miss: all.reduce((s, x) => s + Math.min(60, Math.abs(x - shift)), 0) / all.length };
  }).sort((a, b) => a.miss - b.miss);
  const [first] = scores;
  // The sun is the same a year later. Of the two, the timetable in someone's hand is the earlier one.
  const same = scores.filter((s) => first && (s.start - first.start) % 12 === 0), second = scores.find((s) => !same.includes(s));
  if (!first || first.miss >= 5 || (second && second.miss <= first.miss * 1.5 + 0.7)) return null;
  const start = Math.min(...same.filter((s) => s.miss < 5).map((s) => s.start));
  return candidates.slice(start, start + groups.length);
}

export function guessColumns(pages: readonly PageText[], today?: ServiceDate): MonthlyGuess {
  const { tables, issues } = lay(pages);
  const columns = new Map<string, ProposedColumn>();
  for (const { table, keys } of tables) {
    guess(table).forEach((g, i) => {
      const column = table.columns[i]!, known = columns.get(keys[i]!);
      if (known && known.confidence >= g.confidence) return;
      const texts = column.items.filter(isTime).sort((a, b) => a.v - b.v).map((t) => t.text);
      columns.set(keys[i]!, {
        key: keys[i]!, ...g, page: table.page,
        samples: [...new Set([texts[0], texts[texts.length >> 1], texts[texts.length - 1]].filter((t) => t !== undefined))],
        heading: table.headings.filter((h) => Math.abs(h.u - column.u) < table.time.w * 0.8 && wordOf(h.text)).sort((a, b) => a.v - b.v).map((h) => h.text).join(' '),
        box: boxAt(table, column.u, { v: 0, at: 0, top: table.rows[0]!.top, bottom: table.rows[table.rows.length - 1]!.bottom }, table.time.w * 1.35),
      });
    });
  }
  return { columns: [...columns.values()], months: monthsOf(pages, tables.map((t) => t.table), today), issues };
}

function monthsOf(pages: readonly PageText[], tables: Table[], today?: ServiceDate): MonthlyGuess['months'] {
  if (!tables.length) return [];
  const words = pages.flatMap((p) => p.tokens.map((t) => t.text));
  const years = new Set(words.flatMap((w) => latin(w).match(/(?<!\d)20[2-9]\d(?!\d)/g) ?? []).map(Number));
  if (!years.size && today) for (const add of [0, 1]) years.add(Number(today.slice(0, 4)) + add);
  const named = new Set(words.map(monthOf).filter((m) => m !== null));
  return [...years].flatMap((y) => [...named].map((m) => `${y}-${String(m).padStart(2, '0')}`)).map((month) => {
    const laid = tables.map((t) => datesOf(t, month));
    const inside = laid.flatMap((l) => l.dates).filter((d) => d?.startsWith(month)).length;
    const rows = tables.reduce((s, t) => s + t.rows.length, 0);
    return { month, confidence: Math.round(Math.min(1, (inside / Math.min(rows, 28)) * Math.max(0, ...laid.filter((l) => !l.problem).map((l) => l.score / 2))) * 100) / 100 };
  }).filter((m) => m.confidence > 0).sort((a, b) => b.confidence - a.confidence);
}

/**
 * Rows for review, never for saving as they are. The user has confirmed the month and what every column is. A page that
 * covers parts of two months gives real dates in both.
 */
export function parse(pages: readonly PageText[], confirmedMonth: string, confirmedColumns: ConfirmedColumns, months: BlockMonths = {}): MonthlyScan {
  for (const m of [confirmedMonth, ...Object.values(months)]) if (m !== null && !isMonth(m)) throw new RangeError(`Not a month: ${m}`);
  const whole = lay(pages), { issues } = whole;
  const tables = whole.tables.flatMap((t) => {
    const month = months[t.block] === undefined ? (t.table.main ? confirmedMonth : null) : months[t.block]!;
    return month === null ? [] : [{ ...t, month }];
  });
  const rows: (Omit<MonthlyScan['rows'][number], 'cells'> & { cells: Partial<Record<MonthlyField, Draft>> })[] = [];

  for (const { table, keys, month } of tables) {
    const { page } = table;
    const wanted = keys.map((k, i) => ({ column: table.columns[i]!, meaning: confirmedColumns[k] ?? null })).filter((w): w is { column: Table['columns'][number]; meaning: MonthlyField } => w.meaning !== null && w.meaning !== 'asrLater');
    if (new Set(wanted.map((w) => w.meaning)).size < wanted.length) throw new RangeError('Two columns with the same meaning');
    if (!wanted.length) continue;
    const laid = datesOf(table, month);
    let dates = laid.dates;
    if (laid.problem) issues.push({ code: laid.problem, page });
    else if (!dates.some((d) => d?.startsWith(month)) && !tables.some((o) => o.table !== table && o.month === month && datesOf(o.table, month).dates.some((d) => d?.startsWith(month)))) {
      issues.push({ code: 'weekdays_disagree', page });
      dates = dates.map(() => null);
    }

    const fields: Fields = {};
    for (const { column, meaning } of [...wanted].sort((a, b) => Number(isIqama(a.meaning)) - Number(isIqama(b.meaning)))) {
      const adhan = fields[meaning.replace('Iqama', '') as MonthlyField];
      fields[meaning] = readColumn(table, column, meaning, dates, adhan);
    }
    const changes = check(fields, dates);

    for (const [field, cells] of Object.entries(fields) as [MonthlyField, Draft[]][]) {
      const wrong = cells.filter((c) => c.why === 'not_this_prayer').length;
      if (wrong > cells.length * 0.25) {
        issues.push({ code: 'not_this_prayer', page, field });
        for (const c of cells) if (c.status === 'read') [c.status, c.at] = ['unsure', null];
      } else if (isIqama(field) && cells.filter((c) => c.status === 'read').length < cells.length * 0.4 && !cells.some((c) => c.status === 'placeholder')) {
        issues.push({ code: 'spans_unclear', page, field });
      }
    }
    const reach = [...table.columns.map((c) => c.u), ...table.dates.flatMap((d) => d.slice(0, 1).map((i) => i.u))];
    const [low, high] = [Math.min(...reach), Math.max(...reach)];
    table.rows.forEach((r, n) => {
      const cells = Object.fromEntries(Object.entries(fields).map(([f, c]) => [f, c[n]!])) as Partial<Record<MonthlyField, Draft>>;
      const date = dates[n]!;
      const why = (Object.entries(cells) as [MonthlyField, Draft][]).filter(([, c]) => c.why).map(([field, c]) => ({ code: c.why!, field, page }));
      const row = { page, box: boxAt(table, (low + high) / 2, r, high - low + table.time.w * 1.6), issues: [...why, ...(changes.includes(n) ? [{ code: 'clock_change' as const, page }] : [])] };
      rows.push({ ...row, date, cells });
      // One printed row for several days is a row for each of them.
      for (let day = 1; date !== null && day < (laid.days?.[n] ?? 1); day++) {
        const same = Object.fromEntries(Object.entries(cells).map(([f, c]) => [f, { ...c, carried: c.carried ?? 'merged' }]));
        rows.push({ ...row, issues: [...row.issues], date: zone.addDays(date, day), cells: same });
      }
    });
  }

  const merged = mergeDays(rows);
  const dated = merged.filter((r) => r.date !== null);
  // Counted month by month: a photo may show November's end and leave out December.
  const runs = Object.keys(months).length ? [...new Set(tables.map((t) => t.month))].map((m) => dated.filter((r) => r.date!.startsWith(m))) : [dated];
  if (runs.some((run) => run.length && zone.addDays(run[0]!.date!, run.length - 1) !== run[run.length - 1]!.date)) issues.push({ code: 'rows_missing' });
  const prayers: Prayer[] = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
  return {
    kind: 'monthly', month: confirmedMonth, issues,
    rows: merged.map((r) => ({ ...r, cells: Object.fromEntries(Object.entries(r.cells).map(([f, { weak: _w, why: _y, ...c }]) => [f, c])) })),
    columns: [...new Set(whole.tables.flatMap((t) => t.keys))].map((key) => ({ key, meaning: confirmedColumns[key] ?? null })).map((c) => ({ ...c, meaning: c.meaning === 'asrLater' ? null : c.meaning })),
    fixedIqama: prayers.flatMap((p) => {
      const at = fixedAt(dated.filter((r) => r.cells[`${p}Iqama`]).map((r) => ({ at: r.cells[`${p}Iqama`]!.at, date: r.date! })), p === 'dhuhr');
      return at === null ? [] : [{ field: `${p}Iqama` as const, at }];
    }),
    notes: pages.flatMap((_, n) => notesOf(tables.filter((t) => t.table.page === n).map((t) => t.table))),
  };
}

type RowDraft = Omit<MonthlyScan['rows'][number], 'cells'> & { cells: Partial<Record<MonthlyField, Draft>> };

/** One row per date. Photos that overlap must agree; where they don't, nobody is believed. */
function mergeDays(rows: RowDraft[]): RowDraft[] {
  const byDate = new Map<ServiceDate, RowDraft>();
  const out: RowDraft[] = [];
  for (const row of rows) {
    const seen = row.date === null ? undefined : byDate.get(row.date);
    if (!seen) {
      if (row.date !== null) byDate.set(row.date, row);
      out.push(row);
      continue;
    }
    for (const [field, cell] of Object.entries(row.cells) as [MonthlyField, Draft][]) {
      const old = seen.cells[field];
      if (!old || (old.status !== 'read' && cell.status === 'read')) {
        // One photo read it and the other was unsure.
        seen.cells[field] = cell;
      } else if (old.status === 'read' && cell.status === 'read' && old.at !== cell.at) {
        seen.cells[field] = { ...old, status: 'unsure', at: null };
        seen.issues.push({ code: 'pages_disagree', field, page: row.page });
      }
    }
  }
  return out.sort((a, b) => (a.date === b.date ? 0 : a.date === null ? 1 : b.date === null ? -1 : a.date < b.date ? -1 : 1));
}

function notesOf(tables: Table[]): MonthlyScan['notes'] {
  if (!tables.length) return [];
  const flat = tables[0]!.flat;
  const inBody = (i: Item) => tables.some((t) => i.u > t.left && i.u < t.right && i.v > t.rows[0]!.top && i.v < t.rows[t.rows.length - 1]!.bottom && !t.between.some((b) => b.includes(i)) && t.columns.some((c) => Math.abs(c.u - i.u) < t.time.w));
  const free = flat.items.filter((i) => !i.crop && Math.abs(i.turn) < 25 && !inBody(i)).sort((a, b) => a.u - b.u);
  const used = new Set<Item>();
  const notes: MonthlyScan['notes'] = [];
  for (const start of free) {
    const word = wordOf(start.text);
    const about = word === 'jumuah' || /^friday/.test(letters(start.text)) ? 'jumuah' : word === 'iqama' || /^(after|change)/.test(letters(start.text)) ? 'iqama' : null;
    if (!about || used.has(start)) continue;
    const line = [start];
    for (let grown = true; grown; ) {
      grown = false;
      for (const i of free) {
        if (line.includes(i) || !line.some((l) => Math.abs(l.v - i.v) < Math.max(l.h, i.h) * 0.5 && Math.abs(l.u - i.u) - (l.w + i.w) / 2 < Math.max(l.h, i.h) * 2.5)) continue;
        line.push(i);
        grown = true;
      }
    }
    line.sort((a, b) => a.u - b.u).forEach((i) => used.add(i));
    const text = line.map((i) => i.text).join(' ');
    if (!line.some(isTime) && offsetOf(text) === null) continue;
    const x = Math.min(...line.map((i) => i.box.x)), y = Math.min(...line.map((i) => i.box.y));
    notes.push({ about, text, page: tables[0]!.page, box: { x, y, w: Math.max(...line.map((i) => i.box.x + i.box.w)) - x, h: Math.max(...line.map((i) => i.box.y + i.box.h)) - y } });
  }
  return notes;
}

/** Cells worth reading once more from an enlarged crop: the unsure ones, any time that stands for several days, and any slightly off its neighbours. */
export function cellsToReread(scan: MonthlyScan): { page: number; box: Box }[] {
  const out = new Map<string, { page: number; box: Box }>();
  const lines = new Set<string>();
  for (const row of scan.rows) {
    // The later days of a row printed for several days: its times are in their own cells, and were seen with the first day.
    const line = `${row.page}:${row.box.x}:${row.box.y}`, again = lines.has(line);
    lines.add(line);
    for (const cell of Object.values(row.cells)) {
      if (cell.status !== 'unsure' && (cell.carried === null || (again && cell.carried === 'merged')) && !cell.recheck) continue;
      const { x, y, w, h } = cell.box;
      // A printed word's own box is tight. Give it air, and never more than half a row.
      const pad = cell.text === null ? 0 : h * 0.25;
      out.set(`${cell.page}:${x}:${y}`, { page: cell.page, box: { x: Math.max(0, x - pad), y: Math.max(0, y - pad), w: w + pad * 2, h: h + pad * 2 } });
    }
  }
  return [...out.values()];
}

/** What the reader's readCells gives for one box. Null: the box was no use. */
export interface CellRead { text: string; confidence: number; grey: readonly number[] }

/** The reader's `grey` is 32 values wide. */
const GREY_WIDTH = 32;
/** How tall the tallest thing in the crop is, 0..1 of the crop. Rules between rows run along its edges, and rules between columns from top to bottom: neither is print. */
function inkOf(grey: readonly number[]): number {
  const height = grey.length / GREY_WIDTH;
  const half = (keep: (x: number, y: number) => boolean) => median(grey.filter((_, i) => keep(i % GREY_WIDTH, Math.floor(i / GREY_WIDTH))));
  // The edge of a shadow is a slope, not print.
  const across = ((half((x) => x >= GREY_WIDTH / 2) - half((x) => x < GREY_WIDTH / 2)) / GREY_WIDTH) * 2, down = ((half((_, y) => y >= height / 2) - half((_, y) => y < height / 2)) / height) * 2;
  const middle = median(grey);
  const paper = (x: number, y: number) => middle + across * (x + 0.5 - GREY_WIDTH / 2) + down * (y + 0.5 - height / 2);
  const rows = Array.from({ length: height }, (_, y) => y).filter((y) => y >= Math.round(height * 0.12) && y < height * 0.88);
  const mark = (x: number, y: number) => Math.abs(grey[y * GREY_WIDTH + x]! - paper(x, y)) > 14;
  const near = (x: number, y: number) => [x - 1, x, x + 1].some((n) => n >= 0 && n < GREY_WIDTH && mark(n, y)); // a rule may lean
  const columns = Array.from({ length: GREY_WIDTH - 6 }, (_, x) => x + 3).filter((x) => rows.filter((y) => near(x, y)).length < rows.length * 0.93);
  let run = 0, most = 0;
  for (const y of rows) {
    run = columns.filter((x) => mark(x, y)).length >= 2 ? run + 1 : 0;
    most = Math.max(most, run);
  }
  return most / height;
}

/** Adds what readCells returned, in the same order. Then call parse again. */
export function withReread(pages: readonly PageText[], cells: readonly { page: number; box: Box }[], read: readonly (CellRead | null)[]): PageText[] {
  return pages.map((page, n) => ({
    ...page,
    tokens: [...page.tokens, ...cells.flatMap(({ page: p, box: { x, y, w, h } }, i) => {
      const cell = read[i];
      return p !== n || !cell ? [] : [{
        text: cell.text, confidence: cell.confidence, crop: true, ink: inkOf(cell.grey) * h,
        quad: [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }],
      }];
    })],
  }));
}
