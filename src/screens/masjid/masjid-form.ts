import type { LocationSource, MasjidDetails } from '@/data/contract';

/** What is typed, before it is checked. */
export interface FormValues {
  name: string; nameAr: string; city: string; country: string; notes: string;
  latitude: string; longitude: string; timezone: string | null; locationSource: LocationSource | null;
}
export type FormErrors = Partial<Record<'name' | 'latitude' | 'longitude' | 'timezone', true>>;

export const blankForm: FormValues = {
  name: '', nameAr: '', city: '', country: '', notes: '', latitude: '', longitude: '', timezone: null, locationSource: null,
};

export const formFrom = (m: MasjidDetails): FormValues => ({
  name: m.name, nameAr: m.nameAr ?? '', city: m.city ?? '', country: m.country ?? '', notes: m.notes ?? '',
  latitude: m.latitude === null ? '' : String(m.latitude), longitude: m.longitude === null ? '' : String(m.longitude),
  timezone: m.timezone, locationSource: m.locationSource,
});

/** Accepts Arabic and Persian digits, a decimal comma and the typographic minus that maps and keyboards produce. */
export function parseCoordinate(text: string, limit: number): number | null {
  const plain = text
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[,\u066B]/g, '.')
    .replace(/\u2212/g, '-')
    .replace(/[\u200E\u200F\u061C]/g, '')
    .trim();
  if (!/^-?\d+(\.\d*)?$/.test(plain)) return null;
  const value = Number(plain);
  return Math.abs(value) <= limit ? value : null;
}

export function readForm(v: FormValues): { details: MasjidDetails; errors: null } | { details: null; errors: FormErrors } {
  // Location is optional, but half of one is a mistake.
  const located = v.latitude.trim() !== '' || v.longitude.trim() !== '';
  const latitude = located ? parseCoordinate(v.latitude, 90) : null;
  const longitude = located ? parseCoordinate(v.longitude, 180) : null;
  const badLatitude = located && latitude === null;
  const badLongitude = located && longitude === null;
  const name = v.name.trim();
  if (!name || badLatitude || badLongitude || !v.timezone) {
    return {
      details: null,
      errors: {
        ...(!name && { name: true }), ...(badLatitude && { latitude: true }),
        ...(badLongitude && { longitude: true }), ...(!v.timezone && { timezone: true }),
      },
    };
  }
  const optional = (s: string) => s.trim() || null;
  return {
    errors: null,
    details: {
      name, latitude, longitude, timezone: v.timezone, locationSource: located ? (v.locationSource ?? 'manual') : null,
      nameAr: optional(v.nameAr), city: optional(v.city), country: optional(v.country), notes: optional(v.notes),
    },
  };
}
