import { fromPicker, likelyPeriod, resolvePicked } from '../time';
import type { AdhanEvent, Box, OverrideField, ServiceDate, WallMinutes } from '../types';
import { zone } from '../zone';

/** Below this a value is left empty for the user, never filled in. Set by the measurements in docs/LED-BOARDS.md. */
const SURE = 0.75;
/** Fewer than this and it was not a board, or not one this reader knows. */
const FEWEST = 4;

export type ScanField = Exclude<OverrideField, 'taraweeh' | 'jumuahSalah'>;

export interface BoardScan {
  /** Only times that were read clearly and can belong to one night only. */
  times: Partial<Record<ScanField, WallMinutes>>;
  /** Seen, or expected, but not read well enough to fill in. In board order. */
  unclear: ScanField[];
  /** The board itself shows no time here: blank, or a placeholder such as 0:00. */
  blank: ScanField[];
  /** Where each one is in the photo. */
  boxes: Partial<Record<ScanField, Box>>;
  /** Null unless it was read clearly. */
  date: ServiceDate | null;
}

/** The reader's names for places on the board. One Jumu'ah time is the Khutbah. Adhans first: later ones lean on them. */
const PLACES: readonly (readonly [string, ScanField])[] = [
  ['fajr.adhan', 'fajr'], ['sunrise', 'sunrise'], ['dhuhr.adhan', 'dhuhr'], ['asr.adhan', 'asr'], ['maghrib.adhan', 'maghrib'], ['isha.adhan', 'isha'],
  ['fajr.iqama', 'fajrIqama'], ['dhuhr.iqama', 'dhuhrIqama'], ['asr.iqama', 'asrIqama'], ['maghrib.iqama', 'maghribIqama'], ['isha.iqama', 'ishaIqama'],
  ['jumuah', 'khutbah'],
];
const BOARD_ORDER: readonly ScanField[] = [
  'fajr', 'fajrIqama', 'dhuhr', 'dhuhrIqama', 'asr', 'asrIqama', 'maghrib', 'maghribIqama', 'isha', 'ishaIqama', 'sunrise', 'khutbah',
];
const ADHANS: readonly string[] = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'];

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isSure = (v: unknown) => typeof v === 'number' && v >= SURE;

/** "5:14" as a board shows it. Anything else, 0:09 and 88:88 included, is not a time. */
function clockOf(value: unknown): { hour: number; minute: number } | null {
  const m = typeof value === 'string' && /^(\d{1,2}):(\d{2})$/.exec(value);
  if (!m) return null;
  const [hour, minute] = [Number(m[1]), Number(m[2])];
  return hour >= 1 && hour <= 12 && minute <= 59 ? { hour, minute } : null;
}

function boxOf(v: unknown): Box | null {
  if (!Array.isArray(v) || v.length !== 4 || !v.every((n) => typeof n === 'number' && Number.isFinite(n))) return null;
  const [x, y, w, h] = v as [number, number, number, number];
  return w > 0 && h > 0 ? { x, y, w, h } : null;
}

function dateOf(v: unknown): ServiceDate | null {
  if (!isObject(v) || !isSure(v.conf) || typeof v.value !== 'string') return null;
  try {
    return zone.addDays(v.value, 0);
  } catch {
    return null;
  }
}

/**
 * What the native reader saw, as times of the day. Null when it was not a board that could be read. It only ever
 * suggests: the user checks it against the photo and saves.
 */
export function readBoard(json: string): BoardScan | null {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return null;
  }
  if (!isObject(raw) || raw.found !== true || !isObject(raw.fields)) return null;

  const scan: BoardScan = { times: {}, unclear: [], blank: [], boxes: {}, date: dateOf(raw.date) };
  const adhan: Partial<Record<AdhanEvent, WallMinutes>> = {};
  for (const [place, field] of PLACES) {
    const cell = raw.fields[place];
    if (!isObject(cell)) continue;
    const box = boxOf(cell.box);
    if (box) scan.boxes[field] = box;
    if (cell.status === 'blank' || cell.status === 'placeholder') {
      scan.blank.push(field);
      continue;
    }
    const clock = cell.status === 'time' && isSure(cell.conf) ? clockOf(cell.value) : null;
    // A board shows no AM or PM, so this is the usual half of the day for the prayer. If the night is in doubt, the user decides.
    const picked = clock && resolvePicked(field, fromPicker({ ...clock, period: likelyPeriod(field, clock.hour) }), { adhan });
    if (picked?.kind !== 'resolved') {
      scan.unclear.push(field);
      continue;
    }
    scan.times[field] = picked.at;
    if (ADHANS.includes(field)) adhan[field as AdhanEvent] = picked.at;
  }
  if (Object.keys(scan.times).length < FEWEST) return null;
  const inOrder = (fields: ScanField[]) => BOARD_ORDER.filter((f) => fields.includes(f));
  return { ...scan, unclear: inOrder(scan.unclear), blank: inOrder(scan.blank) };
}
