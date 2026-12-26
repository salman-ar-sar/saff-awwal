import type { AlertPort, AlertPref, NativeAlert, PlannedAlert, Prayer, ResolvedDay, Timed, WallMinutes } from '../types';
import { zone } from '../zone';
import { ALERT_KINDS } from './ids';

export const hm = (h: number, m = 0): WallMinutes => h * 60 + m;
export const prefs = (over: Partial<AlertPref> = {}, only: readonly string[] = ALERT_KINDS): AlertPref[] =>
  ALERT_KINDS.map((alert) => ({ alert, enabled: only.includes(alert), leadMin: 10, soundKey: 'beep', vibrate: true, ...over }));

export interface DayOver {
  id?: string; tz?: string; estimated?: boolean; ramadan?: boolean; khutbah?: WallMinutes | null;
  adhan?: Partial<Record<Prayer, WallMinutes | null>>; iqama?: Partial<Record<Prayer, WallMinutes | null>>;
}
/** A made-up day: tests of alerts need instants, not real prayer times. */
export function day(date: string, { id = 'm1', tz = 'Europe/London', estimated = false, ramadan = false, khutbah = hm(13), adhan, iqama }: DayOver = {}): ResolvedDay {
  const from: Timed['from'] = estimated ? { kind: 'calculated' } : { kind: 'confirmed' };
  const timed = (at: WallMinutes | null | undefined): Timed | null => (at === null || at === undefined ? null : { at, instant: zone.toInstant(date, at, tz), from });
  const a = { fajr: hm(5), dhuhr: hm(12, 29), asr: hm(15, 30), maghrib: hm(18), isha: hm(19, 30), ...adhan };
  const q = { fajr: hm(5, 30), dhuhr: hm(12, 45), asr: hm(15, 50), maghrib: hm(18, 15), isha: hm(20), ...iqama };
  const all = <T extends string>(times: Record<T, WallMinutes | null>) =>
    Object.fromEntries(Object.entries(times).map(([k, v]) => [k, timed(v as WallMinutes | null)])) as Record<T, Timed | null>;
  return {
    masjidId: id, date, timezone: tz, hijri: null, issues: [],
    adhan: all({ ...a, sunrise: hm(6, 30) }), iqama: all(q),
    jumuah: zone.isFriday(date) ? { khutbah: timed(khutbah), salah: null } : null,
    ramadan: ramadan ? { suhoorEnds: timed(a.fajr), iftar: timed(a.maghrib), taraweeh: timed(hm(21)) } : null,
  };
}
export const week = (from: string, count = 8, over?: DayOver) => Array.from({ length: count }, (_, i) => day(zone.addDays(from, i), over));

export const native = (a: PlannedAlert): NativeAlert => ({
  id: a.id, fireAt: a.fireAt, title: a.kind, body: '', soundKey: a.soundKey, vibrate: a.vibrate, hash: `${a.fireAt}|${a.leadMin}|${a.soundKey}`,
});

/** Behaves like the phone: replaces by id, and refuses past its limit, which the real iPhone does silently. */
export class FakePort implements AlertPort {
  held = new Map<string, NativeAlert>();
  log: string[] = [];
  most = 0;
  permission: 'granted' | 'denied' | 'unasked' = 'granted';
  failCancel: (id: string) => boolean = () => false;
  /** Called with the number of the write, from 0. */
  failWrite: (n: number, what: string) => boolean = () => false;
  private writes = 0;
  constructor(private readonly cap = 64) {}

  pending = async () => [...this.held.values()].map(({ id, hash }) => ({ id, hash }));
  async put(a: NativeAlert) {
    this.log.push(`put ${a.id}`);
    if (this.failWrite(this.writes++, a.id)) throw new Error('put_failed');
    if (!this.held.has(a.id) && this.held.size >= this.cap) throw new Error('over the limit');
    this.held.set(a.id, a);
    this.most = Math.max(this.most, this.held.size);
  }
  async cancel(ids: string[]) {
    this.log.push(`cancel ${ids.join(' ')}`);
    if (this.failWrite(this.writes++, 'cancel')) throw new Error('cancel_threw');
    const failed = ids.filter(this.failCancel);
    ids.filter((id) => !failed.includes(id)).forEach((id) => this.held.delete(id));
    return { failed };
  }
  capability = async () => ({ permission: this.permission, exact: true });
}
