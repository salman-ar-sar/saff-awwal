import type { BlockMonths, PageText } from '@/core/monthly';
import { isMonth } from '@/core/monthly/dates';
import type { Meaning } from '@/core/monthly/meaning';
import type { Prayer, ServiceDate } from '@/core/types';
import type { PageDigits } from '@/data/timetable-reader';
import { PRAYERS, type Field } from '@/screens/editor/draft';
import { readDate } from '@/screens/editor/read-date';

/** As a printed timetable has them, left to right. */
export const FIELDS: readonly Field[] = [
  'fajr', 'fajrIqama', 'sunrise', 'dhuhr', 'dhuhrIqama', 'asr', 'asrIqama', 'maghrib', 'maghribIqama', 'isha', 'ishaIqama', 'khutbah', 'jumuahSalah',
];
/** `asrLater` is a second Asr column, which is read by nobody. */
export const MEANINGS: readonly Exclude<Meaning, null>[] = [...FIELDS.slice(0, 7), 'asrLater', ...FIELDS.slice(7)];

export type Columns = Record<string, Meaning>;
export type DraftPage = PageText & { digits: PageDigits };

/** A time the user typed, or an estimate they asked for. It belongs to a printed cell, whatever its column turns out to be. */
export interface TypedTime {
  /** See rowKeys. */
  row: string;
  /** Null where the page has no column for it. */
  column: string | null;
  /** What the column was when it was typed. */
  field: Field;
  /** Null: the user emptied the cell. */
  at: number | null;
  estimated?: true;
}

/** Everything about a timetable being checked. Kept in the database after every change. */
export interface TimetableDraft {
  v: 1;
  /** In the order of the import's photos. Second looks are among the words, marked `crop`. */
  pages: DraftPage[];
  /** Where the photos show several: the first of those that are used. */
  month: string | null;
  /** Where the photos show several months: the month of each, or null for one left out. */
  months?: BlockMonths;
  columns: Columns | null;
  /** The user has said the columns are right, and the second look has been taken. */
  confirmed: boolean;
  typed: TypedTime[];
  /** Dates the user gave to rows, by row. */
  dates: Record<string, ServiceDate>;
  /** Rows left out, and rows that are done with: saved, or kept as they already were. */
  out: string[];
  saved: string[];
  /** Warnings the user has looked at and accepted, by row. */
  accepted: Record<string, string[]>;
  /** Fixed Iqama offers already answered. */
  answered: Prayer[];
  /** The user confirmed the Iqamas that are not on the page, for every day. They are worked out when shown and saved. */
  iqamas?: true;
}

export const newDraft = (pages: DraftPage[]): TimetableDraft => ({
  v: 1, pages, month: null, columns: null, confirmed: false, typed: [], dates: {}, out: [], saved: [], accepted: {}, answered: [],
});

/** Columns of one table share the first part of their key. Two tables may each have a Fajr column; one table may not have two. */
export function sameMeaning(columns: Columns): string[] {
  const seen = new Map<string, string[]>();
  for (const [key, meaning] of Object.entries(columns)) {
    if (meaning === null || meaning === 'asrLater') continue;
    const place = `${key.split('.')[0]}:${meaning}`;
    seen.set(place, [...(seen.get(place) ?? []), key]);
  }
  return [...seen.values()].filter((keys) => keys.length > 1).flat();
}
/** Something to read: at least one column with a use. */
export const hasTimes = (columns: Columns) => Object.values(columns).some((m) => m !== null && m !== 'asrLater');

// ---- Reading a kept draft back. Anything unexpected refuses the whole of it: a draft with parts missing would look finished. ----

type Unknown = Record<string, unknown>;
const isObject = (v: unknown): v is Unknown => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const texts = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');
const values = (v: unknown, is: (x: unknown) => boolean) => isObject(v) && Object.values(v).every(is);
const isDate = (v: unknown) => typeof v === 'string' && readDate(v) !== undefined;
const isMeaning = (v: unknown) => v === null || (MEANINGS as readonly unknown[]).includes(v);
const isField = (v: unknown) => (FIELDS as readonly unknown[]).includes(v);
const isTime = (v: unknown) => v === null || (Number.isInteger(v) && (v as number) >= 0 && (v as number) < 2160);

const isToken = (t: unknown) =>
  isObject(t) && typeof t.text === 'string' && isNumber(t.confidence)
  && Array.isArray(t.quad) && t.quad.length === 4 && t.quad.every((p) => isObject(p) && isNumber(p.x) && isNumber(p.y))
  && (t.crop === undefined || typeof t.crop === 'boolean') && (t.ink === undefined || t.ink === null || isNumber(t.ink));
const isPage = (p: unknown) =>
  isObject(p) && isNumber(p.width) && p.width > 0 && isNumber(p.height) && p.height > 0
  && (p.digits === 'latin' || p.digits === 'arabic') && Array.isArray(p.tokens) && p.tokens.every(isToken);
const isTyped = (t: unknown) =>
  isObject(t) && typeof t.row === 'string' && (t.column === null || typeof t.column === 'string') && isField(t.field) && isTime(t.at)
  && (t.estimated === undefined || t.estimated === true);

/** Null when it is damaged or from another version of the app. */
export function readDraft(payload: unknown, photos: readonly string[]): TimetableDraft | null {
  if (!isObject(payload) || payload.v !== 1) return null;
  const { pages, month, columns, confirmed, typed, dates, out, saved, accepted, answered, months, iqamas } = payload;
  const sound = Array.isArray(pages) && pages.length > 0 && pages.length === photos.length && pages.every(isPage)
    && (month === null || (typeof month === 'string' && isMonth(month)))
    && (months === undefined || values(months, (m) => m === null || (typeof m === 'string' && isMonth(m))))
    && (iqamas === undefined || iqamas === true)
    && (columns === null || values(columns, isMeaning))
    && typeof confirmed === 'boolean'
    && Array.isArray(typed) && typed.every(isTyped)
    && values(dates, isDate) && texts(out) && texts(saved) && values(accepted, texts)
    && texts(answered) && answered.every((p) => (PRAYERS as readonly string[]).includes(p));
  if (!sound) return null;
  const draft = payload as unknown as TimetableDraft;
  const usable = !draft.confirmed || (draft.month !== null && draft.columns !== null && sameMeaning(draft.columns).length === 0 && hasTimes(draft.columns));
  return usable ? draft : null;
}
