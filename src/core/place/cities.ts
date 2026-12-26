/**
 * The bundled GeoNames town list (scripts/build-cities.mjs builds it). It is a few megabytes, so it is
 * read and indexed on the first search, not when the app starts.
 */
export interface City {
  id: number;
  name: string;
  nameAr: string | null;
  /** The spelling the search matched, when it is not `name`: what the person calls the place. */
  matched?: string;
  region: string | null;
  regionAr: string | null;
  countryCode: string;
  country: string;
  countryAr: string | null;
  latitude: number;
  longitude: number;
  timezone: string;
}

interface Asset {
  zones: string[];
  countries: Record<string, [string, string]>;
  regions: [string, string, string][];
  rows: string;
  names: string;
  arabic: string;
  aliases: string;
  arabicAliases: string;
}

/** Case, accents, Arabic vowel marks and letter variants, apostrophes and hyphens all ignored. */
function fold(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036F\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/ø/g, 'o').replace(/ł/g, 'l').replace(/đ/g, 'd').replace(/ħ/g, 'h').replace(/ı/g, 'i')
    .replace(/ß/g, 'ss').replace(/æ/g, 'ae').replace(/œ/g, 'oe')
    .replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/ٱ/g, 'ا')
    .replace(/['’‘ʻʼʿʾ`´]/g, '')
    .replace(/[\s\-_.,/]+/g, ' ')
    .trim();
}
/** fold() for text already known to be ASCII: much cheaper, and it is most of the list. */
const foldAscii = (text: string) => text.toLowerCase().replace(/['`]/g, '').replace(/[\s\-_.,/]+/g, ' ').trim();

interface Index {
  asset: Asset;
  rows: string[];
  names: Map<number, string>;
  arabic: Map<number, string>;
  /** Other spellings, Latin then Arabic. */
  aliases: Map<number, string[]>;
  /** Folded ASCII name of every row, then the other searchable spellings of the rows that have them. */
  keys: string[];
  more: Map<number, string[]>;
}
let index: Index | null = null;

function lines(text: string): Map<number, string> {
  const out = new Map<number, string>();
  for (const line of text ? text.split('\n') : []) {
    const tab = line.indexOf('\t');
    out.set(Number(line.slice(0, tab)), line.slice(tab + 1));
  }
  return out;
}

function load(): Index {
  if (index) return index;
  // Required here, not imported at the top, so that it is only read when first searched.
  const asset = require('./cities.generated.json') as Asset;
  const rows = asset.rows.split('\n');
  const names = lines(asset.names);
  const arabic = lines(asset.arabic);
  const aliases = new Map([...lines(asset.aliases)].map(([i, text]) => [i, text.split('|')]));
  for (const [i, text] of lines(asset.arabicAliases)) aliases.set(i, [...(aliases.get(i) ?? []), ...text.split('|')]);
  const keys = rows.map((row) => foldAscii(row.slice(0, row.indexOf('\t'))));
  const more = new Map<number, string[]>();
  const add = (i: number, key: string) => {
    if (key && key !== keys[i]) more.set(i, [...(more.get(i) ?? []), key]);
  };
  for (const [i, name] of names) add(i, fold(name));
  for (const [i, name] of arabic) add(i, fold(name));
  for (const [i, list] of aliases) for (const name of list) add(i, fold(name));
  index = { asset, rows, names, arabic, aliases, keys, more };
  return index;
}

/** How well a folded spelling answers a query: the whole of it, its start, somewhere inside, or not at all. */
const EXACT = 0;
const START = 1;
const INSIDE = 2;
const NONE = 3;
const fit = (key: string, q: string) => (key === q ? EXACT : key.startsWith(q) ? START : key.includes(q) ? INSIDE : NONE);

/** The spelling that answers best. The listed name wins a tie, then the Arabic name, then the others. */
function matchedSpelling(i: number, ascii: string, name: string, q: string): string | undefined {
  const { arabic, aliases } = load();
  let best = Math.min(fit(foldAscii(ascii), q), fit(fold(name), q));
  let matched: string | undefined;
  const primary = arabic.get(i);
  for (const other of [...(primary ? [primary] : []), ...(aliases.get(i) ?? [])]) {
    const score = fit(fold(other), q);
    if (score < best) [best, matched] = [score, other];
  }
  return matched;
}

function cityAt(i: number, query?: string): City {
  const { asset, rows, names, arabic } = load();
  const row = rows[i]!;
  const tab = row.indexOf('\t');
  const ascii = row.slice(0, tab);
  const packed = row.slice(tab + 1);
  const number = (from: number, to?: number) => parseInt(packed.slice(from, to), 36);
  const [countryCode, region, regionAr] = asset.regions[number(10)]!;
  const [country, countryAr] = asset.countries[countryCode]!;
  const name = names.get(i) ?? ascii;
  const matched = query ? matchedSpelling(i, ascii, name, query) : undefined;
  return {
    id: i, name, nameAr: arabic.get(i) ?? null, ...(matched && { matched }),
    region: region || null, regionAr: regionAr || null, countryCode, country, countryAr: countryAr || null,
    latitude: (number(0, 4) - 90_000) / 1000,
    longitude: (number(4, 8) - 180_000) / 1000,
    timezone: asset.zones[number(8, 10)]!,
  };
}

/** Whole names first, then names starting with the text, then containing it; the bigger town first in each. */
export function searchCities(query: string, limit: number): City[] {
  const q = fold(query);
  if (!q || limit <= 0) return [];
  const { keys, more } = load();
  const found: number[][] = [[], [], []];
  // Rows are stored biggest first, so the first of each kind are the ones to keep. All rows are read:
  // a small town with exactly this name belongs above any partial match.
  for (let i = 0; i < keys.length; i++) {
    let best = fit(keys[i]!, q);
    for (const other of more.get(i) ?? []) best = Math.min(best, fit(other, q));
    if (best !== NONE && found[best]!.length < limit) found[best]!.push(i);
  }
  return found.flat().slice(0, limit).map((i) => cityAt(i, q));
}

/** Every town with exactly this name, biggest first. */
export function citiesNamed(name: string): City[] {
  const q = fold(name);
  if (!q) return [];
  const { keys, more } = load();
  const found: City[] = [];
  keys.forEach((key, i) => {
    if (key === q || more.get(i)?.includes(q)) found.push(cityAt(i, q));
  });
  return found;
}

export const allCities = (): City[] => load().rows.map((_, i) => cityAt(i));
