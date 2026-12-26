import countries from './countries.generated.json';
import { countryCode } from './country';

test.each([
  ['Saudi Arabia', 'SA'], ['المملكة العربية السعودية', 'SA'], ['السعودية', 'SA'], ['ksa', 'SA'], ['SA', 'SA'], ['India', 'IN'], ['الهند', 'IN'],
  ['The Netherlands', 'NL'], ['Türkiye', 'TR'], ['U.K.', 'GB'], ['usa', 'US'],
])('%s is %s', (name, code) => expect(countryCode(name, 'UTC')).toBe(code));

test('every listed country is found by both its names', () => {
  for (const [code, names] of Object.entries(countries)) for (const n of names) if (n) expect([n, countryCode(n, 'UTC')]).toEqual([n, code]);
});
test('the zone fills in for a missing or unknown country, never over a known one', () => {
  expect(countryCode(null, 'Asia/Riyadh')).toBe('SA');
  expect(countryCode('Hejaz', 'Asia/Riyadh')).toBe('SA');
  expect(countryCode('Yemen', 'Asia/Riyadh')).toBe('YE');
  expect(countryCode(null, 'Europe/London')).toBeNull();
  expect(countryCode('toString', 'constructor')).toBeNull();
});
