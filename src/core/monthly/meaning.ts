import type { MonthlyField } from '../types';
import type { Column, Table } from './layout';
import { isTime } from './layout';
import { median } from './straighten';
import { clockOf, isDitto, offsetOf, wordOf, type Clock, type Word } from './text';

export type Meaning = MonthlyField | 'asrLater' | null;
type Known = Exclude<Meaning, null | 'khutbah' | 'jumuahSalah'>;

const DAY = 1440;
/** When each prayer can fall, in minutes of its date. No window is wider than 12 hours, so AM or PM is never a guess. */
const WINDOWS: Record<string, readonly [number, number]> = {
  fajr: [60, 540], sunrise: [180, 600], dhuhr: [630, 930], asr: [780, 1230], maghrib: [900, 1380], isha: [960, 1650], khutbah: [660, 930], jumuahSalah: [660, 960],
};
export const prayerOf = (m: string) => m.replace('Iqama', '').replace('asrLater', 'asr');
export const isIqama = (m: string) => m.endsWith('Iqama');

/** Null when the printed clock time cannot be this prayer. */
export function minutesOf(c: Clock, meaning: string): number | null {
  const [low, high] = WINDOWS[prayerOf(meaning)]!;
  const at = c.hour * 60 + c.minute;
  const options = c.period ? [(c.hour % 12) * 60 + c.minute + (c.period === 'pm' ? 720 : 0)] : c.hour >= 1 && c.hour <= 12 ? [(at % 720), (at % 720) + 720] : [at];
  const fits = [...options, ...options.map((o) => o + DAY)].filter((o) => o >= low && o <= high);
  return fits.length === 1 ? fits[0]! : null;
}

const PAIRED: Known[] = ['fajr', 'fajrIqama', 'sunrise', 'dhuhr', 'dhuhrIqama', 'asr', 'asrLater', 'asrIqama', 'maghrib', 'maghribIqama', 'isha', 'ishaIqama'];
const BEGINS: Known[] = ['fajr', 'sunrise', 'dhuhr', 'asr', 'asrLater', 'maghrib', 'isha'];
const IQAMAS: Known[] = ['fajrIqama', 'dhuhrIqama', 'asrIqama', 'maghribIqama', 'ishaIqama'];
/** Prayer by prayer, or all the beginnings and then all the Iqamas, or the other way round. */
const ORDERS = [PAIRED, [...BEGINS, ...IQAMAS], [...IQAMAS, ...BEGINS]];
const from = (first: Known): Known[] => [...PAIRED.slice(PAIRED.indexOf(first)), ...PAIRED.slice(0, PAIRED.indexOf(first))];
/** Calendars that begin the day at Dhuhr or at Maghrib, and those that print sunrise last. Only where the usual orders do not fit. */
const LESS_USUAL = [from('dhuhr'), from('maghrib'), [...PAIRED.filter((m) => m !== 'sunrise'), 'sunrise' as const]];

/** Where each time falls in the day. Read as anything else, a column that starts at Dhuhr can look like Isha after midnight. */
const RANK = new Map(PAIRED.map((m, i) => [m, i]));

interface Evidence { words: Map<Word, number>; hours: Clock[]; fixed: number; offsets: number }

function evidence(table: Table, column: Column, spacing: number): Evidence {
  const words = new Map<Word, number>();
  const add = (w: Word, n: number) => words.set(w, Math.max(words.get(w) ?? 0, n));
  const heads = table.headings.map((i) => ({ i, w: wordOf(i.text) })).filter((h) => h.w !== null);
  for (const { i, w } of heads) {
    const kind = w === 'begins' || w === 'iqama';
    const off = Math.abs(i.u - column.u) / spacing;
    const few = heads.filter((h) => h.w === 'begins').length <= 2 && heads.filter((h) => h.w === 'iqama').length <= 2;
    if (off < 0.55) add(w!, 3);
    else if (kind && few) {
      // One word over a whole half of the table.
      const rivals = heads.filter((h) => (h.w === 'begins' || h.w === 'iqama') && Math.abs(h.i.u - column.u) < Math.abs(i.u - column.u));
      if (!rivals.length) add(w!, 1.5);
    } else if (!kind && off < 1.6) {
      // One prayer over its two or three columns.
      const rivals = heads.filter((h) => h.w !== 'begins' && h.w !== 'iqama' && Math.abs(h.i.v - i.v) < table.time.h && Math.abs(h.i.u - column.u) < Math.abs(i.u - column.u));
      if (!rivals.length) add(w!, off < 1.1 ? 2 : 1);
    }
  }
  const hours = column.items.filter(isTime).map((i) => clockOf(i.text)!);
  const dittos = column.items.filter((i) => isDitto(i.text)).length;
  const kinds = new Set(hours.map((c) => c.hour * 60 + c.minute)).size;
  const fives = hours.filter((c) => c.minute % 5 === 0).length / Math.max(1, hours.length);
  const fixed = !column.dense || dittos > hours.length || (fives > 0.85 && kinds <= Math.max(6, hours.length / 3)) ? 1 : fives > 0.85 ? 0.5 : -1;
  return { words, hours, fixed, offsets: offsetOf(column.items.map((i) => i.text).join(' ')) ? 1 : 0 };
}

function score(e: Evidence, meaning: Known): number {
  const prayer = prayerOf(meaning), iqama = isIqama(meaning);
  const word = (w: Word) => e.words.get(w) ?? 0;
  const mine = word(prayer as Word), other = Math.max(0, ...(['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha', 'other', 'jumuah'] as Word[]).filter((w) => w !== prayer).map(word));
  const fits = e.hours.length ? e.hours.filter((c) => minutesOf(c, meaning) !== null).length / e.hours.length : 1;
  let s = mine - (mine >= other ? 0 : other - mine) + (fits > 0.8 ? 1 : -8);
  if (meaning !== 'sunrise') s += (word('iqama') - word('begins')) * (iqama ? 1 : -1) * 0.8;
  else s -= Math.max(word('iqama'), word('begins')) * 0.3;
  s += iqama ? e.fixed * 1.2 + e.offsets : -e.fixed * 1.2;
  if (meaning === 'maghribIqama') s += e.fixed < 0 ? 2 : 0; // follows sunset, so it never looks fixed
  if (meaning === 'asrLater') s += word('asr2') || word('asr') ? word('asr2') - 1 : -4;
  return s;
}

/** The best reading of the columns as a set, keeping the prayers in order, and how much better it is than the next one. */
export function guess(table: Table): { meaning: Meaning; confidence: number }[] {
  const columns = table.columns;
  const gaps = columns.slice(1).map((c, i) => c.u - columns[i]!.u);
  const seen = columns.map((c, i) => evidence(table, c, median(gaps.slice(Math.max(0, i - 2), i + 2))));
  const points = seen.map((e) => new Map(PAIRED.map((m) => [m, score(e, m)])));
  const middle = seen.map((e) => (e.hours.length ? median(e.hours.map((c) => (c.hour % 12) * 60 + c.minute)) : null));

  const usual = (column: number, m: Known) => {
    const at = middle[column];
    return at == null ? null : minutesOf({ hour: Math.floor(at / 60) || 12, minute: Math.floor(at % 60), period: null, repaired: false }, m);
  };
  /** Two columns that are in one order as prayers and in the other as times. */
  const outOfOrder = (a: number, was: Meaning, b: number, m: Known) => {
    if (was === null || was === 'asrLater' || m === 'asrLater') return false;
    const [x, y] = [usual(a, was as Known), usual(b, m)];
    return x !== null && y !== null && (x < y) !== (RANK.get(was as Known)! < RANK.get(m)!) && x !== y;
  };

  const best = (banned?: { column: number; meaning: Meaning }) => {
    let top = { score: -Infinity, meanings: [] as Meaning[] };
    for (const order of [...ORDERS, ...LESS_USUAL]) for (const reverse of [false, true]) {
      const unusual = LESS_USUAL.includes(order) ? 1 : 0;
      const steps = columns.map((_, i) => (reverse ? columns.length - 1 - i : i));
      let states = new Map<number, { s: number; path: Meaning[] }>([[-1, { s: 0, path: [] }]]);
      for (const c of steps) {
        const next = new Map<number, { s: number; path: Meaning[] }>();
        const put = (j: number, s: number, path: Meaning[]) => { if (s > (next.get(j)?.s ?? -Infinity)) next.set(j, { s, path }); };
        const no = (m: Meaning) => banned?.column === c && banned.meaning === m;
        for (const [j, { s, path }] of states) {
          if (!no(null)) put(j, s + (seen[c]!.words.get('other') ?? 0) - 0.5, [...path, null]);
          for (let k = j + 1; k < order.length; k++) {
            const m = order[k]!;
            if (no(m)) continue;
            // Two Asr columns only next to each other and only if the second is later.
            if (m === 'asrLater' && (path[path.length - 1] !== 'asr' || (middle[c] ?? 0) <= (middle[steps[path.length - 1]!] ?? 0))) continue;
            const skipped = order.slice(j + 1, k).filter((x) => x !== 'asrLater' && !isIqama(x)).length;
            let last = path.length - 1;
            while (last >= 0 && path[last] === null) last--;
            const wrong = last >= 0 && outOfOrder(steps[last]!, path[last]!, c, m) ? 8 : 0;
            put(k, s + points[c]!.get(m)! - skipped * 0.6 - wrong, [...path, m]);
          }
        }
        states = next;
      }
      for (const { s: points, path } of states.values()) {
        const s = points - unusual;
        if (s > top.score) top = { score: s, meanings: reverse ? [...path].reverse() : path };
      }
    }
    return top;
  };
  const top = best();
  return columns.map((_, i) => {
    const meaning = top.meanings[i] ?? null;
    const margin = top.score - best({ column: i, meaning }).score;
    return { meaning, confidence: Math.round((1 - Math.exp(-Math.max(0, margin) / 2)) * 100) / 100 };
  });
}
