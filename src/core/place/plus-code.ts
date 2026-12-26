// Open Location Code ("plus code") decoding and short-code recovery, following
// google/open-location-code (Apache 2.0). Integer arithmetic on the finest grid, as the spec does.
const DIGITS = '23456789CFGHJMPQRVWX';
const LAT_PRECISION = 8000 * 5 ** 5; // units per degree
const LNG_PRECISION = 8000 * 4 ** 5;

export interface PlusCodeArea { latLo: number; lngLo: number; latHi: number; lngHi: number }

/** What a string is: a complete code, one that needs a nearby town, or not a plus code. */
export function plusCodeKind(code: string): 'full' | 'short' | null {
  const c = code.toUpperCase();
  const sep = c.indexOf('+');
  if (sep < 0 || sep !== c.lastIndexOf('+') || sep > 8 || sep % 2 !== 0 || c.length < 2 || c.length - sep - 1 === 1) return null;
  if (!/^[23456789CFGHJMPQRVWX]*(0*)\+[23456789CFGHJMPQRVWX]*$/.test(c)) return null;
  const pad = c.indexOf('0');
  // Padding fills a full code to eight digits, in pairs, with nothing after the +.
  if (pad >= 0 && (sep !== 8 || pad === 0 || pad % 2 !== 0 || (sep - pad) % 2 !== 0 || c.length > sep + 1)) return null;
  if (sep < 8) return 'short';
  return DIGITS.indexOf(c[0]!) * 20 < 180 && DIGITS.indexOf(c[1]!) * 20 < 360 ? 'full' : null;
}

export function decodePlusCode(code: string): PlusCodeArea | null {
  if (plusCodeKind(code) !== 'full') return null;
  const digits = [...code.toUpperCase().replace(/[+0]/g, '')].slice(0, 15).map((d) => DIGITS.indexOf(d));
  let lat = -90 * LAT_PRECISION;
  let lng = -180 * LNG_PRECISION;
  let latSize = 20 * 20 * LAT_PRECISION;
  let lngSize = 20 * 20 * LNG_PRECISION;
  for (let i = 0; i < Math.min(digits.length, 10); i += 2) {
    latSize /= 20;
    lngSize /= 20;
    lat += digits[i]! * latSize;
    lng += digits[i + 1]! * lngSize;
  }
  for (let i = 10; i < digits.length; i++) {
    latSize /= 5;
    lngSize /= 4;
    lat += Math.floor(digits[i]! / 4) * latSize;
    lng += (digits[i]! % 4) * lngSize;
  }
  return {
    latLo: lat / LAT_PRECISION, lngLo: lng / LNG_PRECISION,
    latHi: (lat + latSize) / LAT_PRECISION, lngHi: (lng + lngSize) / LNG_PRECISION,
  };
}

/** The first `length` (even, up to 8) digits of the code for a point. */
function prefix(latitude: number, longitude: number, length: number): string {
  const units = (degrees: number, precision: number) => Math.floor(Math.round(degrees * precision * 1e6) / 1e6);
  const lat = Math.min(Math.max(units(latitude + 90, LAT_PRECISION), 0), 180 * LAT_PRECISION - 1);
  const lng = ((units(longitude + 180, LNG_PRECISION) % (360 * LNG_PRECISION)) + 360 * LNG_PRECISION) % (360 * LNG_PRECISION);
  let out = '';
  for (let pair = 0; out.length < length; pair++) {
    const size = 20 / 20 ** pair; // degrees
    out += DIGITS[Math.floor(lat / (LAT_PRECISION * size)) % 20]! + DIGITS[Math.floor(lng / (LNG_PRECISION * size)) % 20]!;
  }
  return out;
}

/** The centre of the cell a short code names that is nearest the reference point. */
export function recoverPlusCode(code: string, latitude: number, longitude: number): { latitude: number; longitude: number } | null {
  const kind = plusCodeKind(code);
  if (kind === null) return null;
  const centre = (a: PlusCodeArea) => ({ latitude: (a.latLo + a.latHi) / 2, longitude: (a.lngLo + a.lngHi) / 2 });
  if (kind === 'full') return centre(decodePlusCode(code)!);
  const missing = 8 - code.indexOf('+');
  const resolution = 20 ** (2 - missing / 2);
  const area = decodePlusCode(prefix(latitude, longitude, missing) + code.toUpperCase());
  if (!area) return null;
  const found = centre(area);
  const half = resolution / 2;
  if (latitude + half < found.latitude && found.latitude - resolution >= -90) found.latitude -= resolution;
  else if (latitude - half > found.latitude && found.latitude + resolution <= 90) found.latitude += resolution;
  if (longitude + half < found.longitude) found.longitude -= resolution;
  else if (longitude - half > found.longitude) found.longitude += resolution;
  // Across the date line.
  if (found.longitude >= 180) found.longitude -= 360;
  if (found.longitude < -180) found.longitude += 360;
  return found;
}
