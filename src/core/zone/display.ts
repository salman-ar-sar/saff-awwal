import type { ServiceDate } from '../types';
import { dateFields } from './zone';

export type Lang = 'en' | 'ar';
export type Digits = 'latin' | 'arabic';

// Written out rather than asked of Intl: OS versions differ on Arabic month names, digits and punctuation.
const WEEKDAYS: Record<Lang, readonly string[]> = {
  en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  ar: ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'],
};
const MONTHS: Record<Lang, readonly string[]> = {
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  ar: ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'],
};

/** Latin digits are the default everywhere, Arabic included. */
export function localDigits(text: string, digits: Digits = 'latin'): string {
  return digits === 'latin' ? text : text.replace(/\d/g, (d) => String.fromCharCode(0x0660 + Number(d)));
}

export interface DateParts { weekday: string; day: string; month: string; year: string }

/** The pieces, for layouts that place them separately. */
export function dateParts(date: ServiceDate, lang: Lang, digits: Digits = 'latin'): DateParts {
  const f = dateFields(date);
  return {
    weekday: WEEKDAYS[lang][f.weekday] ?? '',
    day: localDigits(String(f.day), digits),
    month: MONTHS[lang][f.month - 1] ?? '',
    year: localDigits(String(f.year), digits),
  };
}

/** "Friday, 25 December 2026" or "الجمعة، 25 ديسمبر 2026". */
export function formatDate(
  date: ServiceDate, lang: Lang, opts: { weekday?: boolean; year?: boolean; digits?: Digits } = {},
): string {
  const { weekday = true, year = true, digits } = opts;
  const p = dateParts(date, lang, digits);
  const comma = lang === 'ar' ? '، ' : ', ';
  return `${weekday ? p.weekday + comma : ''}${p.day} ${p.month}${year ? ` ${p.year}` : ''}`;
}
