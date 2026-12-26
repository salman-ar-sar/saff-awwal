import { useState } from 'react';

import { fromPicker, likelyPeriod, MAX_DIGITS, readTyped, resolvePicked, toPicker, typedText, type Clock, type PickContext, type Picked } from '@/core/time';
import type { WallMinutes } from '@/core/types';
import { useLocale } from '@/i18n';

import type { Field, Times } from './draft';

/** Where the pad goes once this time is settled: another field, or closed. */
type Then = Field | 'close';
type Period = 'am' | 'pm';
/** What the digits are: a clock time, or minutes after the Adhan. */
type Mode = 'time' | 'gap';
const GAP_DIGITS = 2;

interface PadState {
  field: Field;
  /** Kept from when the pad opened, through every Next: what was typed means something else on the other clock. */
  clock: Clock;
  mode: Mode;
  digits: string;
  /** The next digit replaces a time that was already there. */
  fresh: boolean;
  /** The half an existing time has. It goes when that time is typed over. */
  own: Period | null;
  /** Null until the user taps AM or PM. */
  chosen: Period | null;
  /** Nothing typed or changed yet. Moving on from here changes nothing, and never confirms an estimate. */
  untouched: boolean;
  problem: 'partial' | 'impossible' | null;
  asked: { same: WallMinutes; next: WallMinutes; evening?: WallMinutes; then: Then } | null;
}

export interface NumberPad {
  field: Field;
  clock: Clock;
  /** Null where only a clock time makes sense. */
  mode: Mode | null;
  setMode: (mode: Mode) => void;
  text: string;
  /** What has been typed so far, for a screen reader: the digits, or null when there are none. */
  digits: string;
  period: Period | null;
  untouched: boolean;
  /** The time as it stands, once it is complete and there is no question about its night. */
  preview: WallMinutes | undefined;
  problem: 'partial' | 'impossible' | null;
  asked: PadState['asked'];
  next: Field | null;
  type: (digit: string) => void;
  erase: () => void;
  clear: () => void;
  choose: (period: Period) => void;
  /** Settles what was typed and moves on, or stays and says what is wrong. */
  goTo: (then: Then) => void;
  /** The user says the app's estimate is what their masjid shows. */
  confirmEstimate: () => void;
  answer: (at: WallMinutes) => void;
  /** Back from the question to the keys. */
  retype: () => void;
}

const onClock = (at: WallMinutes) => ((at % 1440) + 1440) % 1440;

/** The number pad's state: one field at a time, in board order. Hour and minute are never filled in for the user. */
export function useNumberPad({ times, order, context, start, after, onSet }: {
  times: Times;
  order: readonly Field[];
  /** The other times on the day, used to tell an evening time from one after midnight. */
  context: PickContext;
  /** Open on this field from the first moment. */
  start?: Field;
  /** The time so many minutes after the field's Adhan, where it has one. Lets an Iqama be typed as minutes. */
  after?: (field: Field, minutes: number) => WallMinutes | undefined;
  onSet: (field: Field, at: WallMinutes | undefined) => void;
}) {
  const { clock: phoneClock } = useLocale();
  // Kept from one Iqama to the next: whoever thinks in minutes does so for all of them.
  const [preferred, setPreferred] = useState<Mode>('time');
  const hasGap = (field: Field) => after?.(field, 0) !== undefined;
  /** The minutes that give this time, or none: before the Adhan, or further from it than can be typed. */
  const gapDigits = (field: Field, value: WallMinutes | undefined) => {
    const minutes = value === undefined ? -1 : value - (after?.(field, 0) ?? Infinity);
    return minutes >= 0 && String(minutes).length <= GAP_DIGITS && after?.(field, minutes) === value ? String(minutes) : '';
  };
  const blank = (field: Field, clock: Clock, wanted = preferred): PadState => {
    const value = times[field];
    const mode = hasGap(field) ? wanted : 'time';
    if (mode === 'gap') {
      return { field, clock, mode, untouched: true, fresh: true, problem: null, asked: null, chosen: null, own: null, digits: gapDigits(field, value) };
    }
    const now = value === undefined ? null : toPicker(value, clock);
    return {
      field, clock, mode, untouched: true, fresh: true, problem: null, asked: null, chosen: null,
      digits: now ? `${clock === '24h' ? String(now.hour).padStart(2, '0') : now.hour}${String(now.minute).padStart(2, '0')}` : '',
      own: now?.period ?? null,
    };
  };
  const [state, setState] = useState<PadState | null>(() => (start ? blank(start, phoneClock) : null));
  const move = (then: Then, clock: Clock) => setState(then === 'close' ? null : blank(then, clock));

  const open = (field: Field) => {
    if (!state) setState(blank(field, phoneClock));
    else if (field !== state.field) goTo(field);
  };

  const periodOf = (s: PadState): Period | null => {
    if (s.clock === '24h' || s.mode === 'gap') return null;
    const typed = readTyped(s.digits, s.clock);
    return s.chosen ?? s.own ?? likelyPeriod(s.field, typed.kind === 'time' ? typed.hour : null);
  };

  const edit = (change: (s: PadState) => Partial<PadState>) =>
    setState((s) => {
      if (!s) return s;
      const next = { ...s, problem: null, asked: null, untouched: false, ...change(s) };
      // Said as soon as it is certain, not only on Next.
      return next.mode === 'time' && readTyped(next.digits, next.clock).kind === 'impossible' ? { ...next, problem: 'impossible' as const } : next;
    });

  function goTo(then: Then) {
    if (!state || state.asked) return;
    const { field, clock } = state;
    if (state.untouched) return move(then, clock);
    if (state.mode === 'gap' && state.digits !== '') {
      onSet(field, after?.(field, Number(state.digits)));
      return move(then, clock);
    }
    const typed = readTyped(state.digits, clock);
    if (typed.kind === 'partial' || typed.kind === 'impossible') return setState({ ...state, problem: typed.kind });
    if (typed.kind === 'empty') {
      if (times[field] !== undefined) onSet(field, undefined);
      return move(then, clock);
    }
    const result = resolve(state, typed);
    if (result.kind === 'ambiguous') {
      return setState({ ...state, asked: { same: result.options[0], next: result.options[1], evening: result.evening, then } });
    }
    onSet(field, result.at);
    move(then, clock);
  }

  function resolve(s: PadState, { hour, minute }: { hour: number; minute: number }): Picked {
    const picked = fromPicker({ hour, minute, period: periodOf(s) });
    const value = times[s.field];
    // Typing the same clock time again keeps the night it already belongs to.
    if (value !== undefined && picked === onClock(value)) return { kind: 'resolved', at: value };
    return resolvePicked(s.field, picked, context);
  }

  function previewOf(s: PadState): WallMinutes | undefined {
    if (s.untouched) return times[s.field];
    if (s.mode === 'gap') return s.digits === '' ? undefined : after?.(s.field, Number(s.digits));
    const typed = readTyped(s.digits, s.clock);
    if (typed.kind !== 'time') return undefined;
    const result = resolve(s, typed);
    return result.kind === 'resolved' ? result.at : undefined;
  }

  const at = state ? order.indexOf(state.field) : -1;
  const nextField = at >= 0 ? order[at + 1] ?? null : null;
  const settle = (value: WallMinutes, then: Then) => {
    if (!state) return;
    onSet(state.field, value);
    move(then, state.clock);
  };

  const setMode = (mode: Mode) => {
    if (!state || state.mode === mode) return;
    setPreferred(mode);
    const next = blank(state.field, state.clock, mode), typed = previewOf(state);
    // What has been typed comes along, said the other way. Half a time says nothing yet.
    if (state.untouched || typed === undefined) return setState(next);
    const now = toPicker(typed, state.clock);
    setState({
      ...next, untouched: false, own: mode === 'time' ? now.period ?? null : null,
      digits: mode === 'gap' ? gapDigits(state.field, typed) : `${state.clock === '24h' ? String(now.hour).padStart(2, '0') : now.hour}${String(now.minute).padStart(2, '0')}`,
    });
  };

  const pad: NumberPad | null = state && {
    field: state.field, clock: state.clock, digits: state.digits, mode: hasGap(state.field) ? state.mode : null, setMode,
    text: state.mode === 'gap' ? state.digits || '–' : typedText(state.digits), period: periodOf(state),
    untouched: state.untouched, preview: previewOf(state), problem: state.problem, asked: state.asked, next: nextField,
    type: (digit) => edit((s) => (s.fresh ? { digits: digit, fresh: false, own: null } : s.digits.length < (s.mode === 'gap' ? GAP_DIGITS : MAX_DIGITS) ? { digits: s.digits + digit } : {})),
    erase: () => edit((s) => ({ digits: s.digits.slice(0, -1), fresh: false })),
    clear: () => {
      onSet(state.field, undefined);
      setState({ ...state, digits: '', own: null, chosen: null, untouched: true, fresh: true, problem: null, asked: null });
    },
    choose: (chosen) => {
      // Tapping the half that is already chosen changes nothing, so it cannot confirm an estimate either.
      if (state.untouched && periodOf(state) === chosen) setState({ ...state, chosen });
      else edit(() => ({ chosen }));
    },
    goTo,
    confirmEstimate: () => {
      const value = times[state.field];
      if (value !== undefined) settle(value, nextField ?? 'close');
    },
    answer: (value) => {
      if (state.asked) settle(value, state.asked.then);
    },
    retype: () => setState({ ...state, asked: null }),
  };
  return { pad, open, close: () => setState(null), dirty: state !== null && !state.untouched };
}
