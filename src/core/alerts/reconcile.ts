import type { AlertPort, NativeAlert, Uuid } from '../types';
import { ALERT_KINDS, parseAlertId } from './ids';

export type CancelReason = 'otherMasjid' | 'makeRoom' | 'notWanted';
export type Step =
  | { kind: 'cancel'; ids: string[]; reason: CancelReason }
  | { kind: 'replace' | 'add'; alert: NativeAlert };
export type Pending = { id: string; hash: string | null };

export interface ReconcileInput {
  /** Null when no masjid is active: everything is cancelled. */
  masjidId: Uuid | null;
  wanted: NativeAlert[];
  pending: Pending[];
  /** Ids whose last cancel failed. While the phone still holds them they take slots, so none is relied on to free one. */
  stuck: string[];
  cap: number;
}

/** Latest first. Read from the id, because the phone's list has no time in it. */
function byLatest(a: string, b: string): number {
  const rank = (id: string) => {
    const ref = parseAlertId(id);
    return ref?.date ? `${ref.date}|${String(ALERT_KINDS.indexOf(ref.kind as never)).padStart(2, '0')}` : '~';
  };
  return rank(a) < rank(b) ? 1 : rank(a) > rank(b) ? -1 : 0;
}

/**
 * The order means that stopping after any step leaves something sensible: another masjid never rings, times already
 * scheduled are corrected before new ones are added, and the "open the app" alert moves last, so it is never later than
 * the cover that is really there.
 */
export function reconcile({ masjidId, wanted, pending, stuck, cap }: ReconcileInput): Step[] {
  const held = new Map(pending.map((p) => [p.id, p.hash]));
  const wantedIds = new Set(wanted.map((a) => a.id));
  const isOurs = (id: string) => masjidId !== null && id.startsWith(`${masjidId}|`);
  const others = pending.filter((p) => !isOurs(p.id)).map((p) => p.id);
  const leftover = pending.filter((p) => isOurs(p.id) && !wantedIds.has(p.id)).map((p) => p.id).sort(byLatest);

  const steps: Step[] = [];
  const cancel = (ids: string[], reason: CancelReason) => { if (ids.length > 0) steps.push({ kind: 'cancel', ids, reason }); };
  const isOpenApp = (a: NativeAlert) => parseAlertId(a.id)?.kind === 'openApp';
  const changed = wanted.filter((a) => held.has(a.id) && held.get(a.id) !== a.hash);
  const missing = wanted.filter((a) => !held.has(a.id)).sort((a, b) => a.fireAt - b.fireAt);
  const put = (alert: NativeAlert): Step => ({ kind: held.has(alert.id) ? 'replace' : 'add', alert });

  cancel(others, 'otherMasjid');
  steps.push(...changed.filter((a) => !isOpenApp(a)).map(put));
  const freed = others.filter((id) => !stuck.includes(id)).length;
  const short = Math.max(0, missing.length - (cap - (pending.length - freed)));
  const reliable = [...leftover.filter((id) => !stuck.includes(id)), ...leftover.filter((id) => stuck.includes(id))];
  cancel(reliable.slice(0, short), 'makeRoom');
  steps.push(...missing.filter((a) => !isOpenApp(a)).map(put));
  steps.push(...[...changed, ...missing].filter(isOpenApp).map(put));
  // Switched off, or no longer a time: these would ring wrongly, so they go even when nothing needs the room.
  cancel(reliable.slice(short), 'notWanted');
  return steps;
}

export interface AlertFailure { id: string; during: 'replace' | 'add' | CancelReason; message: string }
export interface ReconcileResult {
  added: number; replaced: number; cancelled: number;
  failures: AlertFailure[];
  /** Still on the phone though we tried to cancel them. Save these and pass them in next time. */
  stuck: string[];
  /** Not added because the phone was full. */
  noSlot: string[];
  /** A newer run was waiting, so this one stopped between two steps. */
  superseded: boolean;
  /** How many the phone should hold now. */
  held: number;
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** One failed step never stops the rest. The cap is checked again before each add, since a cancel may have failed. */
export async function applySteps(
  steps: Step[],
  { port, pending, cap, superseded = () => false }: { port: AlertPort; pending: Pending[]; cap: number; superseded?: () => boolean },
): Promise<ReconcileResult> {
  const held = new Set(pending.map((p) => p.id));
  const result: ReconcileResult = { added: 0, replaced: 0, cancelled: 0, failures: [], stuck: [], noSlot: [], superseded: false, held: 0 };
  for (const step of steps) {
    if (superseded()) {
      result.superseded = true;
      break;
    }
    if (step.kind === 'cancel') {
      let failed: string[];
      let message = 'cancel_failed';
      try {
        failed = (await port.cancel(step.ids)).failed;
      } catch (error) {
        failed = step.ids;
        message = messageOf(error);
      }
      for (const id of step.ids) {
        if (failed.includes(id)) {
          result.stuck.push(id);
          result.failures.push({ id, during: step.reason, message });
        } else {
          held.delete(id);
          result.cancelled++;
        }
      }
    } else if (step.kind === 'add' && held.size >= cap) {
      result.noSlot.push(step.alert.id);
    } else {
      try {
        await port.put(step.alert);
        held.add(step.alert.id);
        result[step.kind === 'add' ? 'added' : 'replaced']++;
      } catch (error) {
        result.failures.push({ id: step.alert.id, during: step.kind, message: messageOf(error) });
      }
    }
  }
  result.held = held.size;
  return result;
}
