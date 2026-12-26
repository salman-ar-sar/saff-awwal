/// <reference types="jest" />
import { isValid } from '@/core/zone';

import { allCities, citiesNamed, searchCities } from './cities';

const first = (q: string) => searchCities(q, 5)[0];

test('has the towns of GeoNames cities5000, every one with a zone the app accepts', () => {
  const cities = allCities();
  expect(cities.length).toBeGreaterThan(60_000);
  expect([...new Set(cities.map((c) => c.timezone))].filter((tz) => !isValid(tz))).toEqual([]);
  for (const c of cities) {
    if (!(c.name && c.country && /^[A-Z]{2}$/.test(c.countryCode) && Math.abs(c.latitude) <= 90 && Math.abs(c.longitude) <= 180)) {
      throw new Error(`Bad city: ${JSON.stringify(c)}`);
    }
  }
});

test('gives what a form needs', () => {
  expect(first('kozhikode')).toMatchObject({
    name: 'Kozhikode', region: 'Kerala', country: 'India', countryCode: 'IN', timezone: 'Asia/Kolkata', latitude: 11.248, longitude: 75.78,
  });
});

test('ignores case and accents, and reads Arabic', () => {
  expect(first('ZURICH')?.countryCode).toBe('CH');
  expect(first('zürich')?.countryCode).toBe('CH');
  expect(first('Sao Paulo')?.countryCode).toBe('BR');
  expect(first('مكة')?.countryCode).toBe('SA');
  expect(first('الرياض')?.countryCode).toBe('SA');
  expect(first('رياض')?.nameAr?.replace(/[\u064B-\u065F]/g, '')).toContain('رياض'); // stored with vowel marks
  expect(first('القَاهِرَة')?.countryCode).toBe('EG');
});

test.each([
  ['vadakara', 'Vadakara', 'Badagara'],
  ['thalassery', 'Thalassery', 'Tellicherry'],
  ['calicut', 'Calicut', 'Kozhikode'],
  ['BOMBAY', 'Bombay', 'Mumbai'],
])('%s is shown as %s, with the listed name %s', (typed, matched, name) => {
  expect(first(typed)).toMatchObject({ matched, name, countryCode: 'IN' });
  expect(first(typed)?.region).toBeTruthy();
});

test('names a match only when it is not the listed name', () => {
  expect(first('tellicherry')?.matched).toBeUndefined();
  expect(first('zurich')?.matched).toBeUndefined();
});

test('does the same for Arabic, including older Arabic names', () => {
  expect(first('بومباي')).toMatchObject({ name: 'Mumbai', matched: 'بومباي' });
  const mecca = first('مكة')!;
  expect(mecca.matched).toContain('مك');
  expect(mecca.regionAr).toMatch(/[\u0621-\u064A]/);
});

test('an exact match on another spelling ranks above partial matches of other places', () => {
  const found = searchCities('vadakara', 10);
  expect(found[0]).toMatchObject({ name: 'Badagara', matched: 'Vadakara' });
  expect(found.length).toBeGreaterThan(1); // Vadakarai and the like, which only start with it
  // Bisha (listed as Bishah) is smaller than Bishan, which only starts with what was typed.
  expect(first('bisha')).toMatchObject({ matched: 'Bisha', countryCode: 'SA' });
  expect(first('bisha')?.name).not.toBe('Bishan');
  expect(searchCities('bisha', 10).map((c) => c.name)).toContain('Bishan');
});

test.each([
  ['london', ['GB', 'CA']],
  ['hyderabad', ['IN', 'PK']],
  ['tripoli', ['LY', 'LB', 'GR']],
])('%s is several places, each told apart by region and country', (typed, codes) => {
  const found = searchCities(typed, 40);
  expect(found.map((c) => c.countryCode)).toEqual(expect.arrayContaining(codes));
  const exact = codes.map((code) => found.find((c) => c.countryCode === code)!);
  for (const c of exact) expect([c.region, c.country].every(Boolean)).toBe(true);
  expect(new Set(exact.map((c) => `${c.region}, ${c.country}`)).size).toBe(codes.length);
  for (const c of found) expect(c.country).toBeTruthy();
});

test('puts names that start with the text first, biggest first', () => {
  const found = searchCities('york', 100).map((c) => c.name);
  expect(found[0]).toBe('York'); // ahead of the far bigger New York
  expect(found).toContain('New York City');
  expect(found.indexOf('New York City')).toBeGreaterThan(found.indexOf('York'));
});

test('returns nothing for nothing, and no more than asked', () => {
  expect(searchCities('  ', 10)).toEqual([]);
  expect(searchCities('zzzzqqq', 10)).toEqual([]);
  expect(searchCities('a', 7)).toHaveLength(7);
  expect(searchCities('a', 0)).toEqual([]);
});

test('lists the towns with exactly a name', () => {
  expect(citiesNamed('vadakara').map((c) => c.name)).toEqual(['Badagara']);
  expect(citiesNamed('vadak')).toEqual([]);
});

test('searches the whole list quickly', () => {
  allCities();
  searchCities('a', 1);
  const start = performance.now();
  for (const q of ['kozhikode', 'zzzzqqq', 'new', 'مكة', 'a']) searchCities(q, 30);
  const each = (performance.now() - start) / 5;
  process.stdout.write(`search: ${each.toFixed(1)} ms per query\n`);
  expect(each).toBeLessThan(250);
});
