import { applySteps, latestWins, planner, reconcile, type AlertFailure, type ReconcileResult } from '@/core/alerts';
import type { AlertPort, AlertPref, EpochMs, PlannedAlert, ResolvedDay, Uuid } from '@/core/types';

import { resolveSound, type CustomSound, type SoundIssue } from './sounds';
import { toNative, type Words } from './wording';

export interface RefreshInput {
  /** Null when there is no active masjid: everything is cancelled. */
  masjidId: Uuid | null;
  /** Yesterday to a week ahead. Yesterday matters: its Isha can fall after midnight. */
  days: ResolvedDay[];
  prefs: AlertPref[];
  now: EpochMs;
  words: (alert: PlannedAlert) => Words;
  /** The user's own sounds that are really on the phone. */
  sounds: CustomSound[];
  /** `stuck` of the last report. */
  stuck: string[];
  port: AlertPort;
  cap: number;
}

/** For the diagnostics screen. */
export interface AlertReport {
  at: EpochMs;
  /** partial: something failed or found no slot. off: the phone does not allow reminders. unavailable: it could not be asked. */
  status: 'ok' | 'partial' | 'off' | 'unavailable';
  exact: boolean;
  planned: number;
  added: number; replaced: number; cancelled: number; held: number;
  coverageEnds: EpochMs | null;
  dropped: number;
  failures: AlertFailure[];
  stuck: string[];
  soundIssues: { key: string; issue: SoundIssue }[];
  superseded: boolean;
  error: string | null;
}

export async function refreshAlerts(input: RefreshInput, superseded?: () => boolean): Promise<AlertReport> {
  const { masjidId, days, prefs, now, words, sounds, port, cap } = input;
  const report: AlertReport = {
    at: now, status: 'ok', exact: true, planned: 0, added: 0, replaced: 0, cancelled: 0, held: 0, coverageEnds: null,
    dropped: 0, failures: [], stuck: input.stuck, soundIssues: [], superseded: false, error: null,
  };
  try {
    const { permission, exact } = await port.capability();
    report.exact = exact;
    const allowed = permission === 'granted';

    // The cancels decide how many slots there are. If they went differently than expected, plan again knowing that.
    for (let attempt = 0; attempt < 3; attempt++) {
      const pending = await port.pending();
      const planFor = (limit: number) => planner.plan(masjidId ?? '', days, prefs, now, limit);
      let plan = planFor(cap);
      const planned = new Set(plan.alerts.map((a) => a.id));
      const blocked = pending.filter((p) => report.stuck.includes(p.id) && !planned.has(p.id)).length;
      if (blocked > 0) plan = planFor(cap - blocked);

      const issues = new Map<string, SoundIssue>();
      const wanted = plan.alerts.map((alert) => {
        const { key, issue } = resolveSound(alert.soundKey, sounds);
        if (issue) issues.set(alert.soundKey, issue);
        return toNative(alert, words(alert), key);
      });
      const steps = reconcile({ masjidId, wanted, pending, stuck: report.stuck, cap })
        // Without permission nothing can be added. Another masjid's alerts still go, in case it is granted later.
        .filter((s) => allowed || (s.kind === 'cancel' && s.reason === 'otherMasjid'));
      const done: ReconcileResult = await applySteps(steps, { port, pending, cap, superseded });

      report.planned = wanted.length;
      report.coverageEnds = allowed ? plan.coverageEnds : null;
      report.dropped = plan.dropped;
      report.soundIssues = [...issues].map(([key, issue]) => ({ key, issue }));
      report.added += done.added;
      report.replaced += done.replaced;
      report.cancelled += done.cancelled;
      report.held = done.held;
      report.failures = done.failures;
      report.superseded = done.superseded;
      // Stopped early, some old ones were never tried again.
      report.stuck = done.superseded || !allowed ? [...new Set([...report.stuck, ...done.stuck])] : done.stuck;
      report.status = !allowed ? 'off' : done.failures.length + done.noSlot.length > 0 ? 'partial' : 'ok';
      const freed = allowed && blocked > report.stuck.filter((id) => !planned.has(id)).length;
      if (done.superseded || (done.noSlot.length === 0 && !freed)) break;
    }
  } catch (error) {
    report.status = 'unavailable';
    report.error = error instanceof Error ? error.message : String(error);
  }
  return report;
}

/** One refresh at a time. A new request stops the one running, between two steps, and replaces any still waiting. */
export const alertRefresher = () => latestWins(refreshAlerts);
