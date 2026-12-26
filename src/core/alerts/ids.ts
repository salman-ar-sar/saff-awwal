import type { AlertKind, ServiceDate, Uuid } from '../types';

/** Every kind, in the order of a day. */
export const ALERT_KINDS: readonly AlertKind[] = [
  'suhoor', 'fajr.adhan', 'fajr.iqama', 'dhuhr.adhan', 'dhuhr.iqama', 'asr.adhan', 'asr.iqama',
  'iftar', 'maghrib.adhan', 'maghrib.iqama', 'isha.adhan', 'isha.iqama', 'taraweeh',
];

export const alertId = (masjidId: Uuid, date: ServiceDate, kind: AlertKind) => `${masjidId}|${date}|${kind}`;
export const openAppId = (masjidId: Uuid) => `${masjidId}|openApp`;

export interface AlertRef { masjidId: Uuid; date: ServiceDate | null; kind: AlertKind | 'openApp' }

/** Null for anything this app did not name. */
export function parseAlertId(id: string): AlertRef | null {
  const [masjidId, second, third, ...rest] = id.split('|');
  if (!masjidId || rest.length > 0) return null;
  if (second === 'openApp' && third === undefined) return { masjidId, date: null, kind: 'openApp' };
  const kind = ALERT_KINDS.find((k) => k === third);
  return kind && second && /^\d{4}-\d{2}-\d{2}$/.test(second) ? { masjidId, date: second, kind } : null;
}

