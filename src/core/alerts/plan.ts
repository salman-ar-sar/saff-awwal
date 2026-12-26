import type { AlertKind, AlertPlan, AlertPlanner, AlertPref, EpochMs, PlannedAlert, Prayer, ResolvedDay, Timed } from '../types';
import { ALERT_KINDS, alertId, openAppId } from './ids';

const MINUTE = 60_000;
const MAX_LEAD = 30;
/** Service dates planned ahead, counted from the first one that still has an alert to come. */
export const WINDOW_DAYS = 7;

type Event = NonNullable<PlannedAlert['event']>;

/** The time an alert is about, and the earliest moment its lead may reach back to. */
function subject(day: ResolvedDay, kind: AlertKind): { field: Event['field']; time: Timed | null; notBefore: Timed | null; leads: boolean } {
  if (kind === 'suhoor') return { field: 'suhoor', time: day.ramadan?.suhoorEnds ?? null, notBefore: null, leads: true };
  if (kind === 'iftar') return { field: 'maghrib', time: day.ramadan?.iftar ?? null, notBefore: null, leads: false };
  if (kind === 'taraweeh') return { field: 'taraweeh', time: day.ramadan?.taraweeh ?? null, notBefore: null, leads: true };
  const [prayer, part] = kind.split('.') as [Prayer, 'adhan' | 'iqama'];
  if (part === 'adhan') return { field: prayer, time: day.adhan[prayer], notBefore: null, leads: false };
  const khutbah = prayer === 'dhuhr' ? day.jumuah?.khutbah : null;
  return khutbah
    ? { field: 'khutbah', time: khutbah, notBefore: day.adhan.dhuhr, leads: true }
    : { field: `${prayer}Iqama`, time: day.iqama[prayer], notBefore: day.adhan[prayer], leads: true };
}

/**
 * An Adhan or iftar alert sounds at its time: its lead is ignored. An Iqama lead longer than the gap is cut to start at
 * the Adhan, because "30 min to Maghrib Iqama" before Maghrib has begun misleads. An Adhan after its own Iqama is a
 * wrong estimate and cuts nothing. A lead that has already begun is skipped, never sent late: sending it at once would
 * repeat it every time the app opens.
 */
function planOne(day: ResolvedDay, pref: AlertPref): PlannedAlert | null {
  const { field, time, notBefore, leads } = subject(day, pref.alert);
  if (!time) return null;
  const lead = leads ? Math.min(MAX_LEAD, Math.max(0, pref.leadMin)) : 0;
  const wanted = time.instant - lead * MINUTE;
  const fireAt = notBefore && notBefore.instant <= time.instant ? Math.max(wanted, notBefore.instant) : wanted;
  const estimated = time.from.kind === 'estimate' || time.from.kind === 'calculated';
  return {
    id: alertId(day.masjidId, day.date, pref.alert), kind: pref.alert, date: day.date, fireAt,
    event: { field, at: time.at, instant: time.instant, estimated },
    leadMin: Math.round((time.instant - fireAt) / MINUTE), soundKey: pref.soundKey, vibrate: pref.vibrate,
  };
}

const order = (a: PlannedAlert) => ALERT_KINDS.indexOf(a.kind as AlertKind);

/**
 * `coverageEnds` is the last scheduled alert: everything wanted before it is scheduled. `dropped` counts alerts inside
 * the window that found no slot.
 */
function plan(masjidId: string, days: ResolvedDay[], prefs: AlertPref[], now: EpochMs, limit: number): AlertPlan {
  const enabled = prefs.filter((p) => p.enabled);
  const perDay = days
    .filter((d) => d.masjidId === masjidId)
    .sort((a, b) => (a.date < b.date ? -1 : 1))
    .map((day) => enabled.map((p) => planOne(day, p)).filter((a): a is PlannedAlert => a !== null && a.fireAt > now));
  const first = perDay.findIndex((alerts) => alerts.length > 0);
  if (first < 0) return { alerts: [], coverageEnds: null, dropped: 0 };
  const wanted = perDay.slice(first, first + WINDOW_DAYS).flat().sort((a, b) => a.fireAt - b.fireAt || order(a) - order(b));

  // With a single slot, a real reminder is worth more than a warning about none.
  const kept = wanted.slice(0, limit > 1 ? limit - 1 : Math.max(0, limit));
  const last = kept.at(-1);
  if (!last) return { alerts: [], coverageEnds: null, dropped: wanted.length };
  const dropped = wanted.length - kept.length;
  if (limit < 2) return { alerts: kept, coverageEnds: last.fireAt, dropped };
  // A minute before the last alert: always ahead of the first missing one, and the phone was about to sound anyway.
  const fireAt = last.fireAt - MINUTE > now ? last.fireAt - MINUTE : last.fireAt;
  const openApp: PlannedAlert = {
    id: openAppId(masjidId), kind: 'openApp', date: last.date, fireAt, event: null, leadMin: 0, soundKey: 'beep', vibrate: true,
  };
  return { alerts: [...kept, openApp], coverageEnds: last.fireAt, dropped };
}

export const planner: AlertPlanner = { plan };
