import { AppState } from 'react-native';

import type { PendingAlert, PhoneAlerts } from '@/alerts/port';
import { refreshAlerts, type AlertReport } from '@/alerts/refresh';
import type { CustomSound } from '@/alerts/sounds';
import { wording } from '@/alerts/wording';
import { latestWins, parseAlertId } from '@/core/alerts';
import { formatTime } from '@/core/time';
import type { AlertPref, EpochMs, ResolvedDay } from '@/core/types';
import { zone } from '@/core/zone';
import type { AppSettings, Masjid, MasjidStore, ScheduledAlert } from '@/data/contract';
import { translator, type Translate } from '@/i18n/translate';
import type { Language } from '@/i18n/types';

import { resolveDays } from './resolved-days';

/** Long enough for a burst of changes, such as several switches in a row, to become one refresh. */
const SETTLE = 1000;
/** The test alert sounds after 3 seconds and can push out a reminder on an iPhone that is full. */
const AFTER_TEST = 6000;
/** Yesterday, whose Isha can fall after midnight, today and a week. */
export const REMINDER_DAYS = 9;

export interface PhoneState { permission: 'granted' | 'denied' | 'unasked'; exact: boolean }
export interface RemindersState {
  /** What the phone allowed when last asked. Null before that. */
  phone: PhoneState | null;
  /** The last refresh. Null when there was nothing to do. */
  report: AlertReport | null;
}

export interface RemindersDeps {
  now(): EpochMs;
  cap: number;
  createPort(t: Translate, sounds: CustomSound[]): PhoneAlerts;
  checkSounds(sounds: CustomSound[]): Promise<CustomSound[]>;
  rearm(): Promise<void>;
  askPermission(): Promise<boolean>;
  language(setting: AppSettings['language']): Language;
  uses24h(): boolean;
  /** Android before 13 allows reminders without ever asking. There, nothing is set until the user has turned them on here. */
  consent: { given(): boolean; give(): void };
  /** The last report, for the check screen after a restart. */
  saved: { read(): AlertReport | null; write(report: AlertReport | null): void };
  /** The home screen widgets change at the same moments. Never rejects. */
  widget?(store: MasjidStore): Promise<void>;
}

export type Reminders = ReturnType<typeof createReminders>;

const quietly = async (work: () => Promise<unknown>) => {
  try {
    await work();
  } catch {
    // Reminders never get in the way of the app. What went wrong is in the report.
  }
};
const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** The Fajr Adhan has words of its own, so it is a recording of its own. */
export const heard = (pref: AlertPref): AlertPref =>
  pref.alert === 'fajr.adhan' && pref.soundKey === 'adhan' ? { ...pref, soundKey: 'adhanFajr' } : pref;

/**
 * The setting that shows Ramadan times all year is for looking at. It must not wake anyone for Suhoor in another month.
 * Taraweeh goes with the fast of the next day, so its first night is still in Sha'ban and Eid eve has none.
 * The days are in a row; the last one's next day is not known, and is past what is planned.
 */
export const forReminders = (days: ResolvedDay[]): ResolvedDay[] => days.map((day, i) => {
  if (!day.ramadan) return day;
  const fasting = day.hijri?.month === 9;
  const { suhoorEnds, iftar, taraweeh } = day.ramadan;
  return { ...day, ramadan: {
    suhoorEnds: fasting ? suhoorEnds : null, iftar: fasting ? iftar : null, taraweeh: days[i + 1]?.hijri?.month === 9 ? taraweeh : null,
  } };
});

/** Keeps the alerts the phone holds the same as what is saved. One per app: see reminders-phone.ts. */
export function createReminders(deps: RemindersDeps) {
  let store: MasjidStore | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let armed: Promise<void> | null = null;
  let state: RemindersState = { phone: null, report: deps.saved.read() };
  const listeners = new Set<() => void>();

  function publish(next: RemindersState) {
    if (next.report !== state.report) deps.saved.write(next.report);
    state = next;
    listeners.forEach((listener) => listener());
  }

  /** Once per start of the app, with or without a screen, and before anything is read back from the phone. */
  const arm = () => (armed ??= quietly(() => deps.rearm()));

  async function open(from: MasjidStore) {
    const [settings, own] = await Promise.all([from.settings(), from.listSounds()]);
    const language = deps.language(settings.language);
    const clock = settings.timeFormat !== 'system' ? settings.timeFormat : deps.uses24h() ? '24h' as const : '12h' as const;
    const t = translator(language);
    const sounds = await deps.checkSounds(own);
    return { settings, sounds, t, time: (at: number) => formatTime(at, { lang: language, clock }), port: deps.createPort(t, sounds) };
  }

  async function ask(port: PhoneAlerts): Promise<PhoneState> {
    const phone = await port.capability();
    return phone.permission === 'granted' && !deps.consent.given() ? { ...phone, permission: 'unasked' } : phone;
  }

  async function saveStuck(from: MasjidStore, stuck: string[], before: ScheduledAlert[], held: PendingAlert[]) {
    if (stuck.length === before.length && before.every((row) => stuck.includes(row.id))) return;
    await from.replaceScheduled(stuck.map((id) => {
      const alert = held.find((a) => a.id === id);
      return { id, masjidId: parseAlertId(id)?.masjidId ?? '', fireAt: alert?.fireAt ?? 0, hash: alert?.hash ?? '', state: 'cancel_failed' };
    }));
  }

  async function daysFor(from: MasjidStore, masjid: Masjid): Promise<ResolvedDay[]> {
    return forReminders(await resolveDays(from, masjid.id, zone.addDays(zone.today(masjid.timezone, deps.now()), -1), REMINDER_DAYS));
  }

  async function refresh(from: MasjidStore, superseded: () => boolean): Promise<void> {
    const now = deps.now();
    await arm();
    let phone = state.phone;
    try {
      const { settings, sounds, t, time, port } = await open(from);
      const id = settings.activeMasjidId;
      const [masjid, prefs, before] = await Promise.all([id ? from.getMasjid(id) : null, id ? from.alertPrefs(id) : [], from.scheduledAlerts()]);
      phone = await ask(port);
      const held = await port.list();
      const wanted = phone.permission === 'granted' && prefs.some((p) => p.enabled);
      if (!wanted && held.length === 0) {
        await saveStuck(from, [], before, held);
        return publish({ phone, report: null });
      }

      let days: ResolvedDay[] = [];
      let failure: string | null = null;
      try {
        if (wanted && masjid) days = await daysFor(from, masjid);
      } catch (error) {
        failure = messageOf(error);
      }
      if (superseded()) return;
      // Without its times, this masjid's alerts are left as they are. Another masjid's still have to go.
      const allowed: PhoneState = failure === null ? phone : { ...phone, permission: 'unasked' };
      const report = await refreshAlerts({
        masjidId: masjid?.id ?? null, days, prefs: prefs.map(heard), now, sounds, cap: deps.cap,
        words: (alert) => wording(alert, t, time),
        stuck: before.filter((row) => row.state === 'cancel_failed').map((row) => row.id),
        // Asked once per refresh: an answer that changed halfway would not match the days above.
        port: { pending: () => port.pending(), put: (a) => port.put(a), cancel: (ids) => port.cancel(ids), capability: async () => allowed },
      }, superseded);
      await saveStuck(from, report.stuck, before, held);
      if (report.superseded) return;
      publish({ phone, report: failure === null ? report : { ...report, status: 'unavailable', error: failure } });
      await quietly(() => port.tidy());
    } catch (error) {
      publish({
        phone,
        report: {
          at: now, status: 'unavailable', exact: phone?.exact ?? true, planned: 0, added: 0, replaced: 0, cancelled: 0, held: 0,
          coverageEnds: null, dropped: 0, failures: [], stuck: [], soundIssues: [], superseded: false, error: messageOf(error),
        },
      });
    }
  }
  const run = latestWins(refresh);

  /** Refreshes at once. Never rejects. */
  async function now(): Promise<void> {
    if (timer) clearTimeout(timer);
    timer = null;
    const from = store;
    if (!from) return;
    await quietly(() => run(from));
    await deps.widget?.(from);
  }
  /** Refreshes soon. A newer request replaces the one waiting. */
  function request(delay = SETTLE): void {
    if (timer) clearTimeout(timer);
    timer = setTimeout(now, delay);
  }

  return {
    state: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },

    /** While the app has a screen. Returns a function that stops it. */
    start(from: MasjidStore): () => void {
      store = from;
      const changes = from.subscribe(() => request());
      const front = AppState.addEventListener('change', (next) => {
        // Leaving with a change still waiting: the phone may stop the app before the timer does.
        if (next === 'active' || timer) void now();
      });
      void now();
      return () => {
        changes();
        front.remove();
        if (timer) clearTimeout(timer);
        timer = null;
        if (store === from) store = null;
      };
    },

    now,

    /** For the background task: opens the saved times itself. Rejects when nothing could be done, so the phone knows. */
    async topUp(openStore: () => Promise<MasjidStore>): Promise<void> {
      const from = await openStore();
      await run(from);
      await deps.widget?.(from);
      if (state.report?.status === 'unavailable') throw new Error(state.report.error ?? 'unavailable');
    },

    /** Shows the phone's own question if it still can. Explain first. */
    async turnOn(): Promise<boolean> {
      const granted = await deps.askPermission().catch(() => false);
      if (granted) deps.consent.give();
      await now();
      return granted;
    },

    /** Sets everything again, also what the phone wrongly believes is set. */
    async again(): Promise<void> {
      armed = null;
      await now();
    },

    /** What the phone holds, soonest first. */
    async list(): Promise<PendingAlert[]> {
      if (!store) return [];
      const held = await (await open(store)).port.list();
      return held.sort((a, b) => (a.fireAt ?? 0) - (b.fireAt ?? 0));
    },

    /** Sounds in about 3 seconds. */
    async test(soundKey: string, vibrate: boolean): Promise<void> {
      if (!store) return;
      await (await open(store)).port.test(soundKey, vibrate);
      request(AFTER_TEST);
    },
  };
}
