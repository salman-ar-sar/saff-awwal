import type { EpochMs, HijriDate, ServiceDate } from '../types';
import { zone } from '../zone/zone';

const DAY = 86_400_000;

/**
 * Umm al-Qura month lengths, one group per year from 1420. Bit 0 is Muharram: set means 30 days, clear means 29.
 * Three published tables agree on every month here: the hijridate project, R.H. van Gent (Utrecht) and .NET's
 * UmAlQuraCalendar. ICU, which phones and Node use, agrees up to 1450 and is often a day out from 1451 (2029).
 */
const YEARS = [
  'bd2 bc4 b89 a95 52d 5ad b6a 6d4 dc9 d92 aa6 956 2ae 56d 36a b55 aaa 94d 49d 95d',
  '2ba 5b5 5aa d55 a9a 92e 26e 55d ada 6d4 6a5 54b a97 54e aae 5ac ba9 d92 b25 64b',
  'cab 55a b55 6d2 ea5 e4a a95 52d aad 36c 759 6d2 695 52d a5b 4ba 9ba 3b4 b69 b52',
  'aa6 4b6 96d 2ec 6d9 eb2 d54 d2a a56 4ae 96d d6a b54 b29 a93 52b a57 536 ab5 6aa',
  'e93',
].join(' ').split(' ').map((hex) => parseInt(hex, 16));

export const FIRST_HIJRI_YEAR = 1420;
export const LAST_HIJRI_YEAR = FIRST_HIJRI_YEAR + YEARS.length - 1;

/** Days since 1970 on which each month starts, and one more for the end of the table. 1 Muharram 1420 was 1999-04-17. */
const STARTS = [Date.UTC(1999, 3, 17) / DAY];
for (const year of YEARS) for (let m = 0; m < 12; m++) STARTS.push(STARTS[STARTS.length - 1]! + (year & (1 << m) ? 30 : 29));

const toDate = (day: number): ServiceDate => new Date(day * DAY).toISOString().slice(0, 10);
const validOffset = (offset: number) => Number.isInteger(offset) && Math.abs(offset) <= 3;

/**
 * The Hijri date of the daytime of a Gregorian date. An offset of +1 shows the next Hijri day, for a masjid that
 * started the month a day earlier. Null outside the table (1420 to 1500 AH, 1999 to 2077) or on an impossible offset.
 */
export function toHijri(date: ServiceDate, offset = 0): HijriDate | null {
  const day = Date.parse(date) / DAY + offset;
  if (!validOffset(offset) || !(day >= STARTS[0]! && day < STARTS[STARTS.length - 1]!)) return null;
  let [low, high] = [0, STARTS.length - 1]; // the month is the last one that starts on or before the day
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (STARTS[middle]! <= day) low = middle;
    else high = middle;
  }
  return { year: FIRST_HIJRI_YEAR + Math.floor(low / 12), month: (low % 12) + 1, day: day - STARTS[low]! + 1 };
}

/** Every Gregorian date of a Hijri month, 29 or 30 of them, with the masjid's offset. Null outside the table. */
export function hijriMonth(year: number, month: number, offset = 0): ServiceDate[] | null {
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12 || !validOffset(offset)) return null;
  const i = (year - FIRST_HIJRI_YEAR) * 12 + month - 1;
  const [start, end] = [STARTS[i], STARTS[i + 1]];
  if (start === undefined || end === undefined) return null;
  return Array.from({ length: end - start }, (_, n) => toDate(start + n - offset));
}

/**
 * The Hijri date to show at a moment. `maghrib` is that date's Maghrib Adhan; without one the date cannot advance,
 * so the daytime date stays until midnight.
 */
export function hijriAt(
  date: ServiceDate, now: EpochMs, maghrib: EpochMs | null, { offset, advanceAtMaghrib }: { offset: number; advanceAtMaghrib: boolean },
): HijriDate | null {
  const evening = advanceAtMaghrib && maghrib !== null && now >= maghrib;
  return toHijri(evening ? zone.addDays(date, 1) : date, offset);
}
