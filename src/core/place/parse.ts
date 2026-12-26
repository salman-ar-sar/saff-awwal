/**
 * Reads a location someone pasted, with no network. Anything unclear is null: a wrong place would give
 * wrong prayer times and a wrong Qibla, so nothing here is guessed.
 */
import { plusCodeKind, recoverPlusCode } from './plus-code';

export type ParsedLocation =
  | { kind: 'point'; latitude: number; longitude: number }
  | { kind: 'short-link' } // only Google's server knows where it leads
  | { kind: 'needs-city' }; // a short plus code, with no town to measure from
export interface Point { latitude: number; longitude: number }

const NUMBER = String.raw`[+-]?\d+(?:\.\d+)?`;
const round = (n: number) => Math.round(n * 1e6) / 1e6;

function point(latitude: number, longitude: number): ParsedLocation | null {
  if (!(Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180)) return null;
  return { kind: 'point', latitude: round(latitude), longitude: round(longitude) };
}

function plain(text: string): string {
  return text
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/\u066B/g, '.')
    .replace(/\u060C/g, ',')
    .replace(/\u2212/g, '-')
    .replace(/[\u200E\u200F\u061C\u202A-\u202E\u2066-\u2069]/g, '')
    .replace(/\u00A0/g, ' ')
    .trim();
}

// ---- Typed or copied coordinates: the whole text, nothing else around it ----

interface Half { value: number; hemisphere: string }

function pair(first: Half, second: Half): ParsedLocation | null {
  const [a, b] = [first.hemisphere, second.hemisphere];
  if (!a && !b) return point(first.value, second.value);
  if (!a || !b || first.value < 0 || second.value < 0 || /[NS]/.test(a) === /[NS]/.test(b)) return null;
  const [lat, lng] = /[NS]/.test(a) ? [first, second] : [second, first];
  return point(lat.hemisphere === 'S' ? -lat.value : lat.value, lng.hemisphere === 'W' ? -lng.value : lng.value);
}

function decimalPair(text: string): ParsedLocation | null {
  const half = String.raw`([+-]?\d+\.\d+)\s*°?\s*([NSEW])?`;
  const m = new RegExp(String.raw`^${half}(?:\s*[,;]\s*|\s+)${half}$`, 'i').exec(text.replace(/^\((.*)\)$/, '$1').trim());
  if (!m) return null;
  const of = (value: string, hemisphere = '') => ({ value: Number(value), hemisphere: hemisphere.toUpperCase() });
  return pair(of(m[1]!, m[2]), of(m[3]!, m[4]));
}

/** 11°36'28.8"N 75°35'27.6"E, with the letters before or after. */
function degrees(text: string): ParsedLocation | null {
  const angle = String.raw`(\d+(?:\.\d+)?)\s*°\s*(?:(\d+(?:\.\d+)?)\s*['′’]\s*)?(?:(\d+(?:\.\d+)?)\s*(?:"|″|”|''|′′|’’)\s*)?`;
  const read = (d: string, m: string | undefined, s: string | undefined, hemisphere: string): Half | null => {
    // A fraction ends the angle: 11.5° 20' says two different things.
    if ((m !== undefined && d.includes('.')) || (s !== undefined && (m === undefined || m.includes('.')))) return null;
    if (Number(m ?? 0) >= 60 || Number(s ?? 0) >= 60) return null;
    return { value: Number(d) + Number(m ?? 0) / 60 + Number(s ?? 0) / 3600, hemisphere: hemisphere.toUpperCase() };
  };
  const join = String.raw`\s*[,;]?\s*`;
  const after = new RegExp(String.raw`^${angle}([NSEW])${join}${angle}([NSEW])$`, 'i').exec(text);
  const before = new RegExp(String.raw`^([NSEW])\s*${angle}${join}([NSEW])\s*${angle}$`, 'i').exec(text);
  const halves = after
    ? [read(after[1]!, after[2], after[3], after[4]!), read(after[5]!, after[6], after[7], after[8]!)]
    : before
      ? [read(before[2]!, before[3], before[4], before[1]!), read(before[6]!, before[7], before[8], before[5]!)]
      : null;
  return halves?.[0] && halves[1] ? pair(halves[0], halves[1]) : null;
}

// ---- Links ----

function decode(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

/** "11.6,75.5", "loc:11.6,+75.5", and geo's "11.6,75.5(Label)". */
function commaPair(text: string): ParsedLocation | null {
  const m = new RegExp(String.raw`^\s*(?:loc:)?\s*(${NUMBER})\s*,[\s+]*(${NUMBER})\s*(?:\(.*)?$`).exec(text);
  return m ? point(Number(m[1]), Number(m[2])) : null;
}

const queryValue = (query: string, name: string) => {
  const m = new RegExp(`[?&]${name}=([^&#]*)`).exec(query);
  return m ? decode(m[1]!.replace(/\+/g, ' ')) : null;
};

/** One answer from several places in a link: null if there is none, or if they disagree. */
function agreed(found: (ParsedLocation | null)[]): ParsedLocation | null {
  const points = found.filter((p): p is ParsedLocation => p !== null);
  const distinct = new Set(points.map((p) => JSON.stringify(p)));
  return distinct.size === 1 ? points[0]! : null;
}

function geoLink(link: string): ParsedLocation | null {
  const m = /^geo:([^?;]*)(;[^?]*)?(\?.*)?$/i.exec(link);
  if (!m) return null;
  const [, path = '', params = '', query = ''] = m;
  const crs = /;crs=([^;]*)/i.exec(params)?.[1];
  if (crs && crs.toLowerCase() !== 'wgs84') return null;
  const q = queryValue(query, 'q');
  if (q !== null && commaPair(q)) return commaPair(q);
  const [lat, lng] = path.split(',');
  const at = commaPair(`${lat},${lng}`);
  // 0,0 is how Android says "no point, search for q instead".
  return at?.kind === 'point' && at.latitude === 0 && at.longitude === 0 ? null : at;
}

const GOOGLE_HOST = /^(?:www\.|maps\.)?google\.(?:[a-z]{2,3}|com?\.[a-z]{2})$/;
const SHORT_HOSTS = /^(?:maps\.app\.goo\.gl|goo\.gl|g\.co|g\.page)$/;

function webLink(link: string): ParsedLocation | null {
  const m = /^https?:\/\/([^/?#]+)([^?#]*)(\?[^#]*)?/i.exec(link);
  if (!m) return null;
  const host = m[1]!.toLowerCase();
  const path = decode(m[2] ?? '');
  const query = m[3] ?? '';
  if (SHORT_HOSTS.test(host)) return { kind: 'short-link' };
  if (!GOOGLE_HOST.test(host) || !(host.startsWith('maps.') || /^\/maps(\/|$)/.test(path))) return null;

  // !3d…!4d… is the place itself; the @… after /maps/ is only where the map was looking.
  const places = [...decode(link).matchAll(new RegExp(String.raw`!3d(${NUMBER})!4d(${NUMBER})`, 'g'))];
  if (places.length > 0) return agreed(places.map((p) => point(Number(p[1]), Number(p[2]))));
  const named = ['q', 'query', 'll'].map((name) => {
    const value = queryValue(query, name);
    return value === null ? null : commaPair(value);
  });
  const inPath = /\/maps\/(?:place|search)\/([^/]+)/.exec(path)?.[1];
  const given = [...named, inPath ? commaPair(inPath) : null];
  if (given.some(Boolean)) return agreed(given);
  if (/\/maps\/dir(\/|$)/.test(path)) return null;
  const centre = new RegExp(String.raw`/@(${NUMBER}),(${NUMBER})`).exec(path);
  return centre ? point(Number(centre[1]), Number(centre[2])) : null;
}

// ---- Plus codes ----

const CODE = /(?<![A-Za-z0-9+])([23456789CFGHJMPQRVWX]{2,8}\+[23456789CFGHJMPQRVWX]{0,7})(?![A-Za-z0-9+])/gi;

/** The single distinct plus code in a text, or null. Padded and one-pair-short codes are too vague. */
function plusCodeIn(text: string): string | null {
  const codes = new Set<string>();
  for (const [, code] of text.matchAll(CODE)) {
    const kind = plusCodeKind(code!);
    if (kind === 'full' || (kind === 'short' && code!.length - code!.indexOf('+') > 2)) codes.add(code!.toUpperCase());
  }
  return codes.size === 1 ? [...codes][0]! : null;
}

/** The town written after a short code, as in "JH5R+8F Vadakara, Kerala". */
export function plusCodeLocality(text: string): string | null {
  const [match] = plain(text).matchAll(CODE);
  if (!match) return null;
  const rest = plain(text).slice(match.index + match[0].length).split('\n')[0]!.replace(/^[\s,]+/, '');
  const town = rest.split(',')[0]!.trim();
  return town && !/^https?:/i.test(town) ? town : null;
}

// ---- All of them ----

export function parsePastedLocation(text: string, reference?: Point | null): ParsedLocation | null {
  const all = plain(text);
  const links = (all.match(/(?:https?:\/\/|geo:)\S+/gi) ?? []).map((l) => l.replace(/[).,;\]]+$/, (tail) => (l.includes('(') ? tail : '')));
  const fromLinks = links.map((l) => (/^geo:/i.test(l) ? geoLink(l) : webLink(l)));
  const points = fromLinks.filter((p) => p?.kind === 'point');
  if (points.length > 0) return agreed(points);

  const rest = links.reduce((s, l) => s.replace(l, ' '), all).trim();
  const code = plusCodeIn(rest);
  if (code && (plusCodeKind(code) === 'full' || reference)) {
    const at = recoverPlusCode(code, reference?.latitude ?? 0, reference?.longitude ?? 0)!;
    return point(at.latitude, at.longitude);
  }
  if (fromLinks.some((p) => p?.kind === 'short-link')) return { kind: 'short-link' };
  if (code) return { kind: 'needs-city' };
  return links.length === 0 ? decimalPair(rest) ?? degrees(rest) : null;
}
