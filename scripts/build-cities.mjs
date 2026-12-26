// Builds the offline city list from GeoNames (https://download.geonames.org/export/dump/, CC BY 4.0).
//
//   Download cities5000.zip, admin1CodesASCII.txt, countryInfo.txt and alternateNamesV2.zip into an
//   empty directory outside the repo, then:
//   unzip -p "$DIR/alternateNamesV2.zip" alternateNamesV2.txt |
//     node scripts/build-cities.mjs "$DIR" src/core/place/cities.generated.json
//
// The downloads are only ever read as tab-separated text.
//
// A row is "ASCII name<TAB>LLLLOOOOZZR…": latitude*1000+90000 and longitude*1000+180000 as four base-36
// digits each, two for the zone, the rest for the region. names, arabic, aliases and arabicAliases are
// "row number<TAB>text" lines. The two alias lists hold other spellings, shown when a search matches one.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';

const [dir, out] = process.argv.slice(2);
if (!dir || !out) throw new Error('usage: build-cities.mjs <download dir> <output.json> < alternateNamesV2.txt');

const tsv = (text) => text.split('\n').filter((l) => l && !l.startsWith('#')).map((l) => l.split('\t'));
// Tabs and newlines are the asset's separators.
const clean = (s) => s.replace(/[\u0000-\u001F]+/g, ' ').trim();

const cities = tsv(execFileSync('unzip', ['-p', join(dir, 'cities5000.zip'), 'cities5000.txt'], { maxBuffer: 1 << 28 }).toString('utf8'))
  .map((f) => ({
    id: f[0], name: clean(f[1]), ascii: clean(f[2]), lat: Number(f[4]), lon: Number(f[5]), country: f[8],
    admin1: f[10], population: Number(f[14]) || 0, timezone: f[17], others: (f[3] ?? '').split(','),
  }))
  .filter((c) => c.name && c.timezone && /^[A-Z]{2}$/.test(c.country) && Number.isFinite(c.lat) && Number.isFinite(c.lon))
  // The order in the file is the ranking: the app never needs the population itself.
  .sort((a, b) => b.population - a.population || Number(a.id) - Number(b.id));

const countryRows = new Map(tsv(readFileSync(join(dir, 'countryInfo.txt'), 'utf8')).map((f) => [f[0], { name: f[4], id: f[16] }]));
const regionRows = new Map(tsv(readFileSync(join(dir, 'admin1CodesASCII.txt'), 'utf8')).map((f) => [f[0], { name: clean(f[1]), id: f[3] }]));

const wanted = new Set([...cities.map((c) => c.id), ...[...countryRows.values()].map((c) => c.id), ...[...regionRows.values()].map((r) => r.id)]);
const arabic = new Map(); // geonameid -> { name, preferred }
const english = new Map(); // geonameid -> other English names, old ones included (Bombay, Calicut)
const otherArabic = new Map(); // geonameid -> every Arabic spelling, old ones included
const outdated = new Set(); // geonameids whose main GeoNames name is marked as no longer used
const mainName = new Map(cities.map((c) => [c.id, c.name]));
for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
  const [, id, lang, name, preferred, , colloquial, historic] = line.split('\t');
  if (!wanted.has(id) || colloquial === '1') continue;
  if (historic === '1' && mainName.get(id) === name) outdated.add(id);
  if (lang === 'en') english.set(id, [...(english.get(id) ?? []), clean(name)]);
  if (lang !== 'ar' || !/[\u0621-\u064A]/.test(name)) continue;
  otherArabic.set(id, [...(otherArabic.get(id) ?? []), clean(name)]);
  if (historic === '1') continue;
  const best = arabic.get(id);
  if (!best || (preferred === '1' && !best.preferred)) arabic.set(id, { name: clean(name), preferred: preferred === '1' });
}
const ar = (id) => arabic.get(id)?.name ?? '';

const table = (keyOf, rowOf) => {
  const index = new Map();
  const rows = [];
  return {
    rows,
    of(item) {
      const key = keyOf(item);
      if (!index.has(key)) {
        index.set(key, rows.length);
        rows.push(rowOf(item));
      }
      return index.get(key);
    },
  };
};
const zones = table((c) => c.timezone, (c) => c.timezone);
const regions = table((c) => `${c.country}.${c.admin1}`, (c) => {
  const region = regionRows.get(`${c.country}.${c.admin1}`);
  const country = countryRows.get(c.country);
  return [c.country, region?.name ?? '', region ? ar(region.id) : '', country?.name ?? c.country, country ? ar(country.id) : ''];
});
const countries = {};

// The main table must stay pure ASCII to be stored at one byte per character.
const toAscii = (s) => s.replace(/œ/g, 'oe').replace(/Œ/g, 'Oe').replace(/æ/g, 'ae').replace(/ø/g, 'o').replace(/ł/g, 'l')
  .normalize('NFD').replace(/[^\x20-\x7E]/g, '');
const key = (s) => toAscii(s).toLowerCase().replace(/[^a-z0-9]/g, '');
const aliasesOf = (c) => {
  const found = [...(english.get(c.id) ?? []), ...(outdated.has(c.id) ? c.others.filter((a) => /^[A-Z][a-z]+([ '-][A-Za-z]+)*$/.test(a)) : [])];
  const seen = new Set([key(c.ascii), key(c.name)]);
  return found.filter((a) => /^[\x20-\x7B\x7D\x7E]+$/.test(a) && key(a) && !seen.has(key(a)) && seen.add(key(a)));
};
const base36 = (n, width) => n.toString(36).padStart(width, '0');

// Spellings that differ only in vowel marks or hamza are one spelling.
const arabicKey = (s) => s.normalize('NFD').replace(/[\u064B-\u065F\u0670\u0640]/g, '');
const arabicAliasesOf = (c) => {
  const seen = new Set([arabicKey(ar(c.id))]);
  return (otherArabic.get(c.id) ?? []).filter((a) => !seen.has(arabicKey(a)) && seen.add(arabicKey(a)));
};

const aliases = [];
const arabicAliases = [];
const rows = [];
const names = []; // names that differ from their ASCII form
const arabicNames = [];
cities.forEach((c, i) => {
  const ascii = toAscii(c.ascii || c.name);
  const [country, region, regionAr, countryName, countryAr] = regions.rows[regions.of(c)] ?? [];
  countries[country] = [countryName, countryAr];
  rows.push(`${ascii}\t${base36(Math.round(c.lat * 1000) + 90000, 4)}${base36(Math.round(c.lon * 1000) + 180000, 4)}${base36(zones.of(c), 2)}${base36(regions.of(c), 1)}`);
  const other = aliasesOf(c);
  if (other.length) aliases.push(`${i}\t${other.join('|')}`);
  const otherAr = arabicAliasesOf(c);
  if (otherAr.length) arabicAliases.push(`${i}\t${otherAr.join('|')}`);
  if (c.name !== ascii) names.push(`${i}\t${c.name}`);
  if (ar(c.id)) arabicNames.push(`${i}\t${ar(c.id)}`);
});

// Separate strings on purpose: Hermes stores a string with any non-ASCII character at two bytes per character.
const asset = {
  zones: zones.rows,
  countries,
  regions: regions.rows.map(([country, region, regionAr]) => [country, region, regionAr]),
  rows: rows.join('\n'),
  names: names.join('\n'),
  arabic: arabicNames.join('\n'),
  aliases: aliases.join('\n'),
  arabicAliases: arabicAliases.join('\n'),
};
writeFileSync(out, `${JSON.stringify(asset)}\n`);
writeFileSync(join(dirname(out), 'countries.generated.json'), `${JSON.stringify(asset.countries)}\n`);
console.log({ cities: cities.length, arabic: arabicNames.length, accented: names.length, aliased: aliases.length, arabicAliased: arabicAliases.length, regions: regions.rows.length, zones: zones.rows.length });
