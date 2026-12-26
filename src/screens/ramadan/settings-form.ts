import { likelyPeriod, readTyped, toPicker, type Clock } from '@/core/time';
import type { RamadanSettings } from '@/data/contract';
import { parseCoordinate } from '@/screens/masjid/masjid-form';

export type Kind = 'none' | 'fixed' | 'after_isha';
export interface Form {
  suhoor: string;
  kind: Kind;
  time: string;
  /** Null until tapped: Taraweeh is then taken as PM, or AM just after midnight. */
  period: 'am' | 'pm' | null;
  after: string;
  rakats: 'none' | '8' | '20';
  notes: string;
}

export function formOf(s: RamadanSettings, clock: Clock): Form {
  const fixed = s.taraweeh?.kind === 'fixed' ? toPicker(s.taraweeh.minutes, clock) : null;
  return {
    suhoor: String(s.suhoorBeforeFajr),
    kind: s.taraweeh?.kind ?? 'none',
    time: fixed ? `${fixed.hour}:${String(fixed.minute).padStart(2, '0')}` : '',
    period: fixed?.period ?? null,
    after: s.taraweeh?.kind === 'after_isha' ? String(s.taraweeh.minutes) : '',
    rakats: s.rakats === null ? 'none' : `${s.rakats}`,
    notes: s.notes ?? '',
  };
}

/** Whole minutes, in Latin or Arabic digits. */
const minutesIn = (text: string, max: number) => {
  const n = parseCoordinate(text, max);
  return n !== null && n >= 0 && Number.isInteger(n) ? n : null;
};

const latin = (text: string) => text.replace(/[\u0660-\u0669\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) & 0xf));

export const periodOf = (form: Form, clock: Clock) => {
  if (clock === '24h') return null;
  const typed = readTyped(latin(form.time).replace(/\D/g, ''), clock);
  return form.period ?? likelyPeriod('taraweeh', typed.kind === 'time' ? typed.hour : null);
};

/** Minutes of the service date. An AM time is after midnight, so it belongs to the next date. */
function fixedAt(form: Form, clock: Clock): number | null {
  const typed = readTyped(latin(form.time).replace(/[\s:.]/g, '').replace(/\D/g, 'x'), clock);
  if (typed.kind !== 'time') return null;
  const period = periodOf(form, clock);
  const at = (period === null ? typed.hour : (typed.hour % 12) + (period === 'pm' ? 12 : 0)) * 60 + typed.minute;
  return at < 720 ? at + 1440 : at;
}

export type Errors = { suhoor?: true; time?: true; after?: true };

export function readForm(form: Form, clock: Clock): { errors: Errors; patch: RamadanSettings | null } {
  const suhoor = minutesIn(form.suhoor, 60);
  const minutes = form.kind === 'fixed' ? fixedAt(form, clock) : form.kind === 'after_isha' ? minutesIn(form.after, 360) : null;
  const errors: Errors = {
    ...(suhoor === null && { suhoor: true }),
    ...(form.kind === 'fixed' && minutes === null && { time: true }),
    ...(form.kind === 'after_isha' && minutes === null && { after: true }),
  };
  if (Object.keys(errors).length > 0) return { errors, patch: null };
  return {
    errors,
    patch: {
      suhoorBeforeFajr: suhoor!,
      taraweeh: form.kind === 'none' ? null : { kind: form.kind, minutes: minutes! },
      rakats: form.rakats === 'none' ? null : (Number(form.rakats) as 8 | 20),
      notes: form.notes.trim() || null,
    },
  };
}
