import { ar } from './ar';
import { en } from './en';
import { pluralCategory, translator } from './translate';
import type { MessageKey, PluralEntry } from './types';

const keys = Object.keys(en) as MessageKey[];
const params = (s: string) => [...new Set([...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]))].sort();

test('English and Arabic have identical keys', () => {
  expect(Object.keys(ar).sort()).toEqual([...keys].sort());
});

test.each(keys)('%s has matching shape and parameters', (key) => {
  const e: string | PluralEntry = en[key];
  const a: string | PluralEntry = ar[key];
  expect(typeof a).toBe(typeof e);
  if (typeof e === 'string' || typeof a === 'string') {
    expect(params(a as string)).toEqual(params(e as string));
    expect((a as string).trim()).not.toBe('');
  } else {
    // Arabic may spell out one and two, but every form with a number must use it.
    for (const c of ['zero', 'one', 'two', 'few', 'many', 'other'] as const) expect(a[c]).toBeTruthy();
    for (const c of ['few', 'many', 'other'] as const) expect(params(a[c]!)).toEqual(params(e.other));
  }
});

test('the app name is spelled as "first row", without the article', () => {
  expect(en['app.name']).toBe('Saff Awwal');
  expect(ar['app.name']).toBe('صفّ أوّل');
});

test('Arabic text is Arabic', () => {
  const allowed = new Set<MessageKey>(['settings.language.en', 'list.separator', 'masjids.action.for', 'estimate.fields', 'hijri.span', 'monthly.iqama.fixed']);
  for (const key of keys) {
    if (allowed.has(key)) continue;
    const entry = ar[key];
    for (const text of typeof entry === 'string' ? [entry] : Object.values(entry)) expect(text).toMatch(/[\u0600-\u06FF]/);
  }
});

test.each([
  [0, 'zero'], [1, 'one'], [2, 'two'], [3, 'few'], [10, 'few'], [11, 'many'], [25, 'many'], [99, 'many'],
  [100, 'other'], [101, 'other'], [102, 'other'], [103, 'few'], [111, 'many'], [200, 'other'],
] as const)('Arabic plural of %i is %s', (n, category) => {
  expect(pluralCategory('ar', n)).toBe(category);
});

test('plurals read correctly', () => {
  const t = translator('ar');
  expect(t('time.gap.spoken', { count: 2 })).toBe('بعد الأذان بدقيقتين');
  expect(t('time.gap.spoken', { count: 5 })).toBe('بعد الأذان بـ5 دقائق');
  expect(t('time.gap.spoken', { count: 20 })).toBe('بعد الأذان بـ20 دقيقة');
  expect(translator('en')('time.gap.spoken', { count: 1 })).toBe('1 minute after Adhan');
});
