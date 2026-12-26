import countries from './countries.generated.json';

/** A masjid's country is whatever the person typed or picked, in English or Arabic. Rules need its ISO code. */
const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036F\u064B-\u065F\u0670\u0640]/g, '')
  .replace(/^the /, '').replace(/ة/g, 'ه').replace(/[^a-z\u0621-\u064A]/g, '');

const OTHER_NAMES: Readonly<Record<string, readonly string[]>> = {
  SA: ['KSA', 'Kingdom of Saudi Arabia', 'السعودية'], AE: ['UAE', 'Emirates', 'الإمارات'], GB: ['UK', 'Great Britain', 'England', 'Scotland', 'Wales', 'بريطانيا'],
  US: ['USA', 'America', 'United States of America', 'أمريكا'], TR: ['Türkiye'],
};
/** Zones that belong to one country, for masjids saved without one. Only countries with a method of their own. */
const BY_ZONE: Readonly<Record<string, string>> = {
  'Asia/Riyadh': 'SA', 'Asia/Dubai': 'AE', 'Asia/Qatar': 'QA', 'Asia/Kuwait': 'KW', 'Africa/Cairo': 'EG', 'Europe/Istanbul': 'TR',
  'Asia/Tehran': 'IR', 'Asia/Karachi': 'PK', 'Asia/Kolkata': 'IN', 'Asia/Calcutta': 'IN', 'Asia/Dhaka': 'BD', 'Asia/Kabul': 'AF',
  'Asia/Singapore': 'SG', 'Asia/Jakarta': 'ID', 'Asia/Makassar': 'ID', 'Asia/Jayapura': 'ID', 'Asia/Pontianak': 'ID',
};

let codes: Map<string, string> | null = null;
function table(): Map<string, string> {
  codes ??= new Map([
    ...Object.entries(countries).flatMap(([code, names]) => [code, ...names].map((n): [string, string] => [fold(n), code])),
    ...Object.entries(OTHER_NAMES).flatMap(([code, names]) => names.map((n): [string, string] => [fold(n), code])),
  ].filter(([name]) => name));
  return codes;
}

/** What was typed wins. The zone is used only when nothing was typed or it is not a country we know. */
export function countryCode(country: string | null, timezone: string): string | null {
  return (country && table().get(fold(country))) || (Object.hasOwn(BY_ZONE, timezone) ? BY_ZONE[timezone]! : null);
}
