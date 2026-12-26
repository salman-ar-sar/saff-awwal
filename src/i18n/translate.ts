import { ar } from './ar';
import { en } from './en';
import type { Args, Language, MessageKey, PluralCategory, PluralEntry } from './types';

const catalogues: Record<Language, Record<MessageKey, string | PluralEntry>> = { en, ar };

/** CLDR cardinal rules for whole numbers. */
export function pluralCategory(language: Language, count: number): PluralCategory {
  if (language === 'en') return count === 1 ? 'one' : 'other';
  if (count === 0) return 'zero';
  if (count === 1) return 'one';
  if (count === 2) return 'two';
  const rest = count % 100;
  if (rest >= 3 && rest <= 10) return 'few';
  if (rest >= 11) return 'many';
  return 'other';
}

export type Translate = <K extends MessageKey>(key: K, ...args: Args<K>) => string;

export function translator(language: Language): Translate {
  return (key, ...args) => {
    const params = (args[0] ?? {}) as Record<string, string | number>;
    const entry = catalogues[language][key];
    const text = typeof entry === 'string' ? entry : (entry[pluralCategory(language, Number(params.count))] ?? entry.other);
    return text.replace(/\{(\w+)\}/g, (whole, name: string) => String(params[name] ?? whole));
  };
}
