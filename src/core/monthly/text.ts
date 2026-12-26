import type { Prayer } from '../types';

/** Arabic-Indic digits, and the marks printed between hours and minutes, as a Latin keyboard types them. */
export const latin = (s: string) =>
  s.replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x660)).replace(/[٫∶：]/g, ':').replace(/[‎‏‪-‮⁦-⁩]/g, '');

/** Letters only, lower case, without accents, so that "Jamā‘ah" and "JAMA'AH" are one word. */
export const letters = (s: string) =>
  s.normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f\u064b-\u065f]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/[^a-z\u0621-\u06ff]/g, '');

export interface Clock { hour: number; minute: number; period: 'am' | 'pm' | null; repaired: boolean }

/**
 * A printed time. ML Kit reads 1 as I, l or | in some fonts, and both engines drop the colon of small print; those are
 * put back but marked `repaired`, and only count when the days around them agree. No other letter is taken for a digit.
 */
export function clockOf(raw: string): Clock | null {
  const text = latin(raw).trim();
  const m = /^['"*•(]?([0-9Il|]{1,2})\s?([:.,;·])\s?([0-9Il|]{2})\s*([ap]\.?m\.?)?[*)'",.]?$/i.exec(text) ?? /^()()()([0-9Il|]{3,4})([ap]m)?$/i.exec(text);
  if (!m) return null;
  const whole = m[1] === '' ? m[4]! : null;
  const digits = (s: string) => Number(s.replace(/[Il|]/g, '1'));
  const hour = digits(whole ? whole.slice(0, -2) : m[1]!), minute = digits(whole ? whole.slice(-2) : m[3]!);
  const suffix = (whole ? m[5] : m[4])?.[0]?.toLowerCase();
  if (hour > 23 || minute > 59 || (suffix && (hour < 1 || hour > 12))) return null;
  return { hour, minute, period: suffix === 'a' ? 'am' : suffix === 'p' ? 'pm' : null, repaired: whole !== null || /[Il|]/.test(text.replace(/[ap]\.?m\.?/i, '')) };
}

/** 1 to 31, for day columns. "1st" and "19*" count. */
export function dayOf(raw: string): number | null {
  const m = /^\*?([0-9Il|]{1,2})(?:st|nd|rd|th|[*°'"’.,)])?$/.exec(latin(raw).trim());
  const n = m ? Number(m[1]!.replace(/[Il|]/g, '1')) : 0;
  return n >= 1 && n <= 31 ? n : null;
}

/** "01-02" or "11 to 15": a row for several days. It may also be a day and a month, so only a whole column of them settles it. */
export function rangeOf(raw: string): readonly [number, number] | null {
  const m = /^\*?([0-9Il|]{1,2})\s?(?:[-–—~/]|to)\s?([0-9Il|]{1,2})\*?$/i.exec(latin(raw).trim());
  const [a, b] = m ? [m[1]!, m[2]!].map((s) => Number(s.replace(/[Il|]/g, '1'))) as [number, number] : [0, 0];
  return a >= 1 && b > a && b <= 31 ? [a, b] : null;
}

const WEEKDAYS = [
  ['sun', 'sunday', 'الاحد', 'احد'], ['mon', 'monday', 'الاثنين', 'اثنين'], ['tue', 'tues', 'tuesday', 'الثلاثاء', 'ثلاثاء'], ['wed', 'weds', 'wednesday', 'الاربعاء', 'اربعاء'],
  ['thu', 'thur', 'thurs', 'thursday', 'الخميس', 'خميس'], ['fri', 'friday', 'الجمعه', 'جمعه'], ['sat', 'saturday', 'السبت', 'سبت'],
];
export function weekdayOf(raw: string): number | null {
  const w = letters(raw);
  const at = w ? WEEKDAYS.findIndex((names) => names.includes(w)) : -1;
  return at < 0 ? null : at;
}

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const ARABIC_MONTHS = ['يناير', 'فبراير', 'مارس', 'ابريل', 'مايو', 'يونيو', 'يوليو', 'اغسطس', 'سبتمبر', 'اكتوبر', 'نوفمبر', 'ديسمبر'];
/** 1 to 12. English names may be shortened to three letters. */
export function monthOf(raw: string): number | null {
  const w = letters(raw);
  if (w.length < 3) return null;
  let at = MONTHS.findIndex((m) => m === w || m.slice(0, 3) === w || (w === 'sept' && m === 'september'));
  if (at < 0) at = ARABIC_MONTHS.indexOf(w);
  if (at < 0 && w.length > 4) at = MONTHS.findIndex((m) => alike(w, m) > 0.8);
  return at < 0 ? null : at + 1;
}

export type Word = Prayer | 'sunrise' | 'begins' | 'iqama' | 'jumuah' | 'other' | 'asr2';
const WORDS: Record<Word, string[]> = {
  fajr: ['fajr', 'fajar', 'subh', 'dawn', 'subhsadiq', 'sehri', 'suhoor', 'suhur', 'imsak', 'الفجر', 'فجر'],
  sunrise: ['sunrise', 'shuruq', 'shurooq', 'shurouq', 'shourouk', 'snrs', 'الشروق', 'شروق'],
  dhuhr: ['dhuhr', 'zuhr', 'duhr', 'dhuhur', 'zohar', 'zohr', 'zuhar', 'thuhr', 'zawal', 'الظهر', 'ظهر'],
  asr: ['asr', 'العصر', 'عصر'],
  maghrib: ['maghrib', 'magrib', 'maghreb', 'iftar', 'sunset', 'المغرب', 'مغرب'],
  isha: ['isha', 'esha', 'ishaa', 'العشاء', 'عشاء'],
  begins: ['begins', 'begin', 'beginning', 'start', 'starts', 'adhan', 'azan', 'athan', 'azaan', 'الاذان', 'اذان', 'بدايه'],
  iqama: ['iqama', 'iqamah', 'iqaamah', 'jamaat', 'jamaah', 'jamat', 'jamah', 'jammat', 'congregation', 'الاقامه', 'اقامه', 'جماعه'],
  jumuah: ['jumuah', 'jumah', 'jummah', 'jumma', 'juma', 'khutbah', 'khutba', 'الجمعه'],
  asr2: ['hanafi', 'mithl'],
  other: ['ishraq', 'duha', 'chasht', 'zawaal', 'istiwa', 'tahajjud', 'midnight', 'taraweeh', 'tarawih'],
};
const seenWords = new Map<string, Word | null>();
/** What a heading word means. Longer words may have a letter wrong. */
export function wordOf(raw: string): Word | null {
  let known = seenWords.get(raw);
  if (known === undefined) {
    if (seenWords.size > 2000) seenWords.clear();
    seenWords.set(raw, (known = lookUp(raw)));
  }
  return known;
}
function lookUp(raw: string): Word | null {
  const w = letters(raw);
  if (w.length < 3) return null;
  let best: Word | null = null, score = w.length > 3 ? 0.72 : 0.99;
  for (const [word, names] of Object.entries(WORDS) as [Word, string[]][]) {
    for (const name of names) {
      const s = alike(w, name);
      if (s > score || (s === 1 && score < 1)) [best, score] = [word, s];
    }
  }
  return best;
}

/** 1 for the same word, 0 for nothing in common: edit distance over the longer length. */
function alike(a: string, b: string): number {
  if (a === b) return 1;
  if (Math.abs(a.length - b.length) > Math.max(a.length, b.length) * 0.3) return 0;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next.push(Math.min(next[j - 1]! + 1, row[j]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1)));
    row = next;
  }
  return 1 - row[b.length]! / Math.max(a.length, b.length);
}

/** Printed on purpose to say there is no time here. */
export const isPlaceholder = (raw: string) => /^([-–—]+|n\/?a|x+)$/i.test(raw.trim());
/** "Same as above": quote marks as the engines see them, "do.", arrows. */
export const isDitto = (raw: string) => /^(["'“”„‟″〃״’‘`,.•·:]+|do\.?|ditto|-do-|[↓⬇⇩▼|]+)$/i.test(raw.trim());
/** "+5", "5 min after", "20 mins after Suhur ends". */
export function offsetOf(text: string): number | null {
  const t = latin(text);
  const m = /^\+\s?(\d{1,2})(?:\s*min\w*\.?)?$/i.exec(t.trim()) ?? /(?:^|\s)\+?(\d{1,2})\s*min\w*\.?\s*after\b/i.exec(t);
  const n = m ? Number(m[1]) : 0;
  return n >= 1 && n <= 60 ? n : null;
}
