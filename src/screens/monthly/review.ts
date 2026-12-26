import { minutesOf } from '@/core/monthly/meaning';
import { median } from '@/core/monthly/straighten';
import { rangeOf } from '@/core/monthly/text';
import type { PrintedDay } from '@/core/engine';
import type { AdhanEvent, ConfirmedDay, Issue, IssueCode, MonthlyCell, MonthlyField, MonthlyIssueCode, MonthlyScan, SaveDay, ServiceDate, UserCalcChoices } from '@/core/types';
import { zone } from '@/core/zone';
import { dateFields } from '@/core/zone/zone';
import type { DayDraft, Masjid } from '@/data/contract';
import { dayCheck } from '@/screens/editor/day-check';
import type { MasjidTimes } from '@/services/resolved-days';
import { ADHANS, isAdhan, toSaveDay, type Field } from '@/screens/editor/draft';

import { FIELDS, type TimetableDraft, type TypedTime } from './draft';

type Row = MonthlyScan['rows'][number];

export interface ReviewCell {
  field: Field;
  /** Its column on the page. Null where the page has none. */
  column: string | null;
  cell: MonthlyCell | null;
  at: number | undefined;
  estimated: boolean;
  /** Not on the page: worked out from the saved days, and confirmed by the user for all days at once. */
  filled: boolean;
  /** What the user put there, if they did. */
  typed: TypedTime | null;
  /** Printed, or needed to save the day, and still empty. */
  open: boolean;
  /** Why it was left empty, where there is more to say than "not clear". */
  why: MonthlyIssueCode | null;
}
export interface ReviewDay {
  key: string;
  page: number;
  box: Row['box'];
  date: ServiceDate | null;
  /** The page itself did not settle the date. */
  undated: boolean;
  cells: ReviewCell[];
  clockChange: boolean;
  out: boolean;
  saved: boolean;
}
/** A correction whose place is gone since the columns changed. */
export interface Homeless { typed: TypedTime; date: ServiceDate | null }

/**
 * A row by where it is on the page, which stays the same whatever the user says the month and the columns are. A
 * printed row for several days makes several rows in one place, counted in date order.
 */
export function rowKeys(rows: readonly Row[]): string[] {
  const seen = new Map<string, number>();
  return rows.map(({ page, box }) => {
    const place = `${page}|${box.x.toFixed(4)},${box.y.toFixed(4)}`;
    const n = seen.get(place) ?? 0;
    seen.set(place, n + 1);
    return `${place}|${n}`;
  });
}

/** Whether a time typed under one name can be the same time under another. */
function fits(at: number, field: MonthlyField): boolean {
  const clock = at % 1440;
  return minutesOf({ hour: Math.floor(clock / 60), minute: clock % 60, period: clock < 720 ? 'am' : 'pm', repaired: false }, field) === at;
}

/** The column that a field of this row was read from. Tables of different kinds can each have one. */
function columnFor(field: Field, row: Row, columns: MonthlyScan['columns']): string | null {
  const own = columns.filter((c) => c.meaning === field);
  if (own.length <= 1) return own[0]?.key ?? null;
  const whole = own.find(({ key }) => columns.every((c) => c.meaning === null || c.key.split('.')[0] !== key.split('.')[0] || c.meaning in row.cells));
  return (whole ?? own[0]!).key;
}

/** Puts what the user typed on a row where it belongs now, and returns what no longer belongs anywhere. */
function place(typed: readonly TypedTime[], row: Row, columns: MonthlyScan['columns']) {
  const placed = new Map<Field, TypedTime>();
  const homeless: TypedTime[] = [];
  const put = (field: Field, t: TypedTime) => {
    if (!placed.has(field)) placed.set(field, t);
    else if (t.at !== null && !t.estimated) homeless.push(t);
  };
  // The latest first, and a time typed into a printed cell before one typed where the page had no column.
  for (const t of [...typed].reverse().sort((a, b) => Number(a.column === null) - Number(b.column === null))) {
    const now = t.column === null ? null : columns.find((c) => c.key === t.column)?.meaning ?? null;
    if (now !== null && now in row.cells && (t.at === null || now === t.field || fits(t.at, now))) put(now, t);
    else if (t.at === null) continue; // an emptied cell in a column that is not used
    else if (!(t.field in row.cells)) put(t.field, t);
    else if (t.column === null && !t.estimated) put(t.field, t);
    else if (!t.estimated) homeless.push(t);
  }
  return { placed, homeless };
}

const REASONS: readonly MonthlyIssueCode[] = ['jump', 'out_of_order', 'iqama_before_adhan', 'not_this_prayer', 'odd_iqama', 'spans_unclear', 'pages_disagree'];
/** Nothing is printed there on purpose, as far as the page says. */
export const printedBlank = (cell: MonthlyCell | null) => cell === null || cell.status === 'blank' || cell.status === 'placeholder';

export type IqamasFor = MasjidTimes['iqamasFor'];
const IQAMAS = FIELDS.filter((f): f is Exclude<Field, AdhanEvent> => !isAdhan(f));

/** The Iqamas and Friday times that a day of the page is missing. One that is printed but not clear is not among them. */
export function missingIqamas(day: Pick<ReviewDay, 'date' | 'cells'>, iqamasFor: IqamasFor) {
  if (day.date === null) return {};
  const adhans = Object.fromEntries(day.cells.flatMap((c) => (isAdhan(c.field) && c.at !== undefined && !c.estimated ? [[c.field, c.at]] : [])));
  const found = iqamasFor(day.date, adhans);
  const missing = IQAMAS.filter((f) => {
    const cell = day.cells.find((c) => c.field === f);
    return found[f] && (!cell || (cell.at === undefined && cell.typed === null && printedBlank(cell.cell)));
  });
  return Object.fromEntries(missing.map((f) => [f, found[f]!])) as Partial<Record<Field, { at: number; from: ServiceDate[] }>>;
}

function fillIn(day: ReviewDay, iqamasFor: IqamasFor): ReviewDay {
  const found = missingIqamas(day, iqamasFor);
  const filled = (Object.keys(found) as Field[]).map((field): ReviewCell => ({
    ...(day.cells.find((c) => c.field === field) ?? { field, column: null, cell: null, estimated: false, typed: null, why: null }),
    at: found[field]!.at, filled: true, open: false,
  }));
  if (filled.length === 0) return day;
  const all = [...day.cells.filter((c) => !(c.field in found)), ...filled];
  return { ...day, cells: all.sort((a, b) => FIELDS.indexOf(a.field) - FIELDS.indexOf(b.field)) };
}

/** `iqamasFor` is used only where the user has confirmed the Iqamas for every day. */
export function reviewDays(scan: MonthlyScan, draft: TimetableDraft, iqamasFor?: IqamasFor): { days: ReviewDay[]; homeless: Homeless[] } {
  const keys = rowKeys(scan.rows);
  const homeless: Homeless[] = [];
  const known = new Set(keys);
  for (const typed of draft.typed) if (!known.has(typed.row) && typed.at !== null && !typed.estimated) homeless.push({ typed, date: null });
  const days = scan.rows.map((row, n): ReviewDay => {
    const key = keys[n]!;
    const date = draft.dates[key] ?? row.date;
    const { placed, homeless: lost } = place(draft.typed.filter((t) => t.row === key), row, scan.columns);
    homeless.push(...lost.map((typed) => ({ typed, date })));
    const friday = date !== null && dateFields(date).weekday === 5;
    const cells = FIELDS.filter((f) => f in row.cells || placed.has(f) || isAdhan(f)).map((field): ReviewCell => {
      const cell = row.cells[field] ?? null;
      const typed = placed.get(field);
      const at = typed ? typed.at ?? undefined : cell?.status === 'read' && cell.at !== null ? cell.at : undefined;
      const jumuah = field === 'khutbah' || field === 'jumuahSalah';
      // An Iqama the user emptied, or the page leaves blank, is settled. An Adhan never is: a day needs all six.
      const settled = !isAdhan(field) && (typed !== undefined || printedBlank(cell) || (jumuah && !friday));
      return {
        field, cell, at, column: cell && columnFor(field, row, scan.columns),
        estimated: !!typed?.estimated, filled: false, typed: typed ?? null, open: at === undefined && !settled,
        why: at === undefined ? row.issues.find((i) => i.field === field && REASONS.includes(i.code))?.code ?? null : null,
      };
    });
    return {
      key, page: row.page, box: row.box, date, undated: row.date === null, cells,
      clockChange: row.issues.some((i) => i.code === 'clock_change'), out: draft.out.includes(key), saved: draft.saved.includes(key),
    };
  });
  return { days: draft.iqamas && iqamasFor ? days.map((d) => (d.saved || d.out ? d : fillIn(d, iqamasFor))) : days, homeless };
}

export const dayDraft = (day: ReviewDay, date: ServiceDate): DayDraft => ({
  date,
  times: Object.fromEntries(day.cells.flatMap((c) => (c.at === undefined ? [] : [[c.field, c.at]]))),
  estimatedAdhans: day.cells.flatMap((c) => (c.estimated && isAdhan(c.field) ? [c.field] : [])),
  ...(day.cells.some((c) => c.filled) && { fromEstimate: day.cells.filter((c) => c.filled).map((c) => c.field) }),
});

/** What the checks need besides the page itself. */
export interface Saved { masjid: Masjid; choices: UserCalcChoices; history: readonly ConfirmedDay[] }
export type DayState = 'ready' | 'look' | 'out' | 'saved';
export interface CheckedDay extends ReviewDay {
  state: DayState;
  errors: Issue[];
  /** Not accepted yet. */
  warnings: Issue[];
  acceptedCodes: IssueCode[];
  /** Another row has the same date. */
  twice: boolean;
}

/** Changes whenever the user should look at a warning again. */
export const signature = (i: Issue) => JSON.stringify([i.code, i.field, i.params ?? null]);
/**
 * Warnings that say the same of every day they are on, such as a Khutbah before Dhuhr, can be answered together. A
 * jump cannot: each one may be a time that was read wrongly.
 */
export const sameKind = (i: Issue) =>
  i.code === 'jump_over_15' ? null : JSON.stringify([i.code, i.field, i.params?.from, i.params?.before, i.params?.next]);
const apart = (a: ServiceDate, b: ServiceDate) => Math.abs(Date.parse(a) - Date.parse(b));

/**
 * The daily editor's own check, for each day of the page. Its neighbours are the other days on the page and the saved
 * ones, whichever is nearest. `kept` holds earlier answers: one correction must not cost thirty-one checks.
 */
export function checkDays(days: readonly ReviewDay[], accepted: TimetableDraft['accepted'], saved: Saved, kept: Map<string, Issue[]>): CheckedDay[] {
  const active = days.filter((d) => !d.out && !d.saved && d.date !== null);
  const all = new Map<ServiceDate, ConfirmedDay>(saved.history.map((d) => [d.date, d]));
  for (const d of active) {
    const whole = toSaveDay(dayDraft(d, d.date!), 'monthly_scan', []);
    if (whole) all.set(d.date!, whole);
  }
  const dates = [...all.keys()].sort();
  const nearestTo = (date: ServiceDate) => {
    let best: ServiceDate | null = null;
    for (const other of dates) if (other !== date && (best === null || apart(other, date) < apart(best, date))) best = other;
    return best === null ? null : all.get(best)!;
  };
  return days.map((d): CheckedDay => {
    const none = { ...d, errors: [], warnings: [], acceptedCodes: [], twice: false };
    if (d.saved || d.out) return { ...none, state: d.saved ? 'saved' : 'out' };
    if (d.date === null) return { ...none, state: 'look' };
    const { date } = d;
    const nearest = nearestTo(date), nextDay = all.get(zone.addDays(date, 1)) ?? null;
    const draft = dayDraft(d, date);
    const id = JSON.stringify([draft, nearest, nextDay?.adhan.fajr, nextDay?.estimatedAdhans, saved.choices, saved.masjid]);
    const issues = kept.get(id) ?? dayCheck({ masjid: saved.masjid, choices: saved.choices, nearest, nextDay }, date)(draft);
    kept.set(id, issues);
    const errors = issues.filter((i) => i.severity === 'block');
    const seen = (i: Issue) => !!accepted[d.key]?.includes(signature(i));
    const warnings = issues.filter((i) => i.severity === 'warn' && !seen(i));
    const acceptedCodes = [...new Set(issues.filter((i) => i.severity === 'warn' && seen(i)).map((i) => i.code))];
    const twice = active.some((o) => o !== d && o.date === date);
    return { ...d, errors, warnings, acceptedCodes, twice, state: errors.length || warnings.length || twice ? 'look' : 'ready' };
  });
}

/** Whether there is anything on the day for the user to look at, even if it could be saved as it is. */
export const needsLook = (d: CheckedDay) => d.state === 'look' || (d.state === 'ready' && d.cells.some((c) => c.open));

/** Null for a day that cannot be saved. */
export function saveDayOf(d: CheckedDay, importId: string, ifExists: SaveDay['ifExists']): SaveDay | null {
  if (d.state !== 'ready' || d.date === null) return null;
  const day = toSaveDay(dayDraft(d, d.date), 'monthly_scan', d.acceptedCodes);
  return day && { ...day, importId, ifExists };
}

/** Adhans with nothing printed for them, on days still to be saved. Only for these may the user ask for an estimate. */
export const unprinted = (days: readonly CheckedDay[]): { event: AdhanEvent; days: CheckedDay[] }[] =>
  ADHANS.map((event) => ({
    event,
    days: days.filter((d) => !d.out && !d.saved && d.date !== null && d.cells.some((c) => c.field === event && c.at === undefined && printedBlank(c.cell))),
  })).filter((e) => e.days.length > 0);

/**
 * The undated rows that follow one the user has dated, for as long as they are evenly spaced: a larger gap may be a row
 * that was missed. None where the page prints rows for several days each.
 */
export function rowsBelow(days: readonly ReviewDay[], key: string, pages: TimetableDraft['pages']): ReviewDay[] {
  const from = days.find((d) => d.key === key);
  if (!from?.undated || from.date === null || pages[from.page]!.tokens.filter((t) => !t.crop && rangeOf(t.text)).length >= 5) return [];
  const rows = days.filter((d) => d.page === from.page && d.undated);
  const middle = (d: ReviewDay) => d.box.y + d.box.h / 2;
  const usual = median(rows.slice(1).map((d, i) => middle(d) - middle(rows[i]!)));
  const out: ReviewDay[] = [];
  for (let i = rows.indexOf(from) + 1; i < rows.length; i++) {
    if (rows[i]!.date !== null || Math.abs(middle(rows[i]!) - middle(rows[i - 1]!) - usual) > usual * 0.4) break;
    out.push(rows[i]!);
  }
  return out;
}

/**
 * What the user typed into a cell takes the place of anything typed there before. A line printed for several days is
 * one cell on the page, so its other days in `days` follow, unless they were given a time of their own.
 */
export function typeInto(draft: TimetableDraft, day: ReviewDay, field: Field, at: number | null, estimated = false, days: readonly ReviewDay[] = []): TimetableDraft {
  const cellOf = (d: ReviewDay) => d.cells.find((c) => c.field === field);
  const line = (key: string) => key.slice(0, key.lastIndexOf('|'));
  const own = cellOf(day);
  const others = own?.cell == null ? [] : days.filter((d) => {
    const theirs = cellOf(d);
    return d.key !== day.key && !d.saved && line(d.key) === line(day.key) && theirs !== undefined && theirs.at === own.at && !!theirs.typed === !!own.typed;
  });
  const changed = [day, ...others], old = new Set(changed.map((d) => cellOf(d)?.typed));
  const typed = changed.map((d): TypedTime => ({ row: d.key, column: cellOf(d)?.column ?? null, field, at, ...(estimated && { estimated: true as const }) }));
  return { ...draft, typed: [...draft.typed.filter((t) => !old.has(t)), ...typed] };
}

/** What the page itself says on the days that are settled, to compare with the published methods. */
export function printedDays(days: readonly CheckedDay[]): PrintedDay[] {
  return days.filter((d) => d.state === 'ready' && d.date !== null).map((d) => {
    const own = d.cells.filter((c) => c.at !== undefined && !c.estimated && !c.filled);
    return {
      date: d.date!,
      adhan: Object.fromEntries(own.filter((c) => isAdhan(c.field)).map((c) => [c.field, c.at])),
      iqama: Object.fromEntries(own.filter((c) => !isAdhan(c.field)).map((c) => [c.field.replace('Iqama', ''), c.at])),
    };
  });
}
