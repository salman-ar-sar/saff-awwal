import { useState } from 'react';

import type { AdhanEvent, Issue, ServiceDate, TimetableSource, UserCalcChoices, WallMinutes } from '@/core/types';
import { zone } from '@/core/zone';
import type { DayDraft, Masjid, MasjidStore, StoredDay } from '@/data/contract';
import { keepingPhoto } from '@/data/photos';
import { useStore } from '@/hooks/store-provider';
import type { Scan } from '@/screens/scan/session';
import { loadTimes, type MasjidTimes } from '@/services/resolved-days';

import { calculatedDraft, type CalculatedStart } from './calculation';
import { confirmedNextFajr, dayCheck } from './day-check';
import { ADHANS, draftFromDay, draftFromGuess, emptyDraft, partialTimes, PRAYERS, sameDraft, setTime, toSaveDay, type Field } from './draft';

export interface EditorData {
  masjid: Masjid;
  existing: StoredDay | null;
  nearest: StoredDay | null;
  nextDay: StoredDay | null;
  choices: UserCalcChoices;
  /** Another saved day of this masjid to start from. */
  copy: StoredDay | null;
  times: MasjidTimes;
  /** With only one masjid its name says nothing. */
  several: boolean;
}

export async function loadEditor(store: MasjidStore, masjidId: string, date: ServiceDate, copyDate?: ServiceDate): Promise<EditorData | null> {
  const masjid = await store.getMasjid(masjidId);
  if (!masjid) return null;
  const [existing, nearest, nextDay, choices, copy, times, masjids] = await Promise.all([
    store.getDay(masjidId, date),
    store.nearestDay(masjidId, date),
    store.getDay(masjidId, zone.addDays(date, 1)),
    store.calcChoices(masjidId),
    copyDate ? store.getDay(masjidId, copyDate) : null,
    loadTimes(store, masjidId),
    store.listMasjids(),
  ]);
  return { masjid, existing, nearest, nextDay, choices, copy, times, several: masjids.length > 1 };
}

/** Changes whenever the user should look at the warnings again. */
const signature = (issues: Issue[]) =>
  JSON.stringify(issues.filter((i) => i.severity === 'warn').map((i) => [i.code, i.field, i.params]));

/** A board read from a photo, with whatever the user has changed since. It moves with them when they correct the date. */
export interface ScanStart { scan: Scan; draft: DayDraft }

/** Times to fill an empty day with: a calculation the user chose, or what Home shows for the date. */
export type EditorStart = CalculatedStart | 'estimate' | null;

function startFrom(start: EditorStart, { masjid, times }: EditorData, date: ServiceDate) {
  if (start !== 'estimate') return start && calculatedDraft(masjid, date, start);
  const day = times.guess(date);
  const sunTooHigh = (['fajr', 'isha'] as const).filter((e) => masjid.latitude !== null && day.adhan[e] === null);
  return { draft: draftFromGuess(day), sunTooHigh: sunTooHigh as AdhanEvent[] };
}

/** The draft for one date. Only `save` writes, and only what the validator lets through. */
export function useDayEditor(data: EditorData, date: ServiceDate, start: EditorStart, scanned: ScanStart | null) {
  const store = useStore();
  const { masjid } = data;

  const [initial] = useState(() => {
    const saved = data.existing ? draftFromDay(data.existing) : emptyDraft(date);
    // The user has just photographed this board, so it fills the editor even over saved times. Saving is still theirs.
    if (scanned) return { saved, first: { ...scanned.draft, date }, calculated: null, copied: null };
    // Saved times always win over a copied or a calculated start.
    const copied = data.existing ? null : data.copy;
    const calculated = !data.existing && !copied ? startFrom(start, data, date) : null;
    const first = copied ? draftFromDay(copied, date) : calculated?.draft ?? saved;
    // Home already showed these, so leaving without touching them loses nothing.
    return { saved: start === 'estimate' && calculated ? first : saved, first, calculated, copied };
  });
  const [draft, setDraft] = useState(initial.first);
  /** Iqamas and Friday times the app put in since the screen opened. They look like estimates until the user has saved. */
  const [filled, setFilled] = useState<readonly Field[]>([]);
  const [source, setSource] = useState<TimetableSource>(() =>
    scanned ? 'daily_scan' : initial.copied ? 'copy' : data.existing?.source === 'copy' || data.existing?.source === 'daily_scan' ? data.existing.source : 'manual');
  /** The day these times were copied from, if they were. */
  const [copiedFrom, setCopiedFrom] = useState(initial.copied);
  const fromBoard = source === 'daily_scan';
  const scan = fromBoard ? scanned?.scan ?? null : null;
  const [check] = useState(() => dayCheck(data, date));
  const [checked, setChecked] = useState(false); // problems appear once the user has tried to save
  const [shownWarnings, setShownWarnings] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const issues = checked ? check(draft) : [];
  const errors = issues.filter((i) => i.severity === 'block');
  const warnings = issues.filter((i) => i.severity === 'warn');
  const warningsSeen = errors.length === 0 && warnings.length > 0 && shownWarnings === signature(issues);

  /**
   * Returns what happened, so the screen can move on, announce or explain. Warnings need `accept`, which counts
   * only for the warnings on screen: a second tap on Save, or an edit in between, never accepts them.
   */
  async function save({ accept = false } = {}): Promise<'saved' | 'blocked' | 'warned' | 'failed'> {
    if (saving) return 'blocked';
    const found = check(draft);
    setChecked(true);
    if (found.some((i) => i.severity === 'block')) return 'blocked';
    if (found.length > 0 && !(accept && shownWarnings === signature(found))) {
      setShownWarnings(signature(found));
      return 'warned';
    }
    // Confirmed estimates that were not changed are still the app's own work, so the day must not be learned from.
    const { existing } = data;
    // The same goes for a copy of such a day.
    const base = source === 'copy' ? copiedFrom : source === 'manual' ? existing : null;
    const stillGuess = base?.source === 'estimate_confirmed'
      && ADHANS.some((e) => !base.estimatedAdhans.includes(e) && draft.times[e] === base.adhan[e]);
    const day = toSaveDay(draft, stillGuess ? 'estimate_confirmed' : source, [...new Set(found.map((i) => i.code))]);
    if (!day) return 'blocked';
    setSaving(true);
    try {
      if (scan) await keepingPhoto(scan.photo.uri, (photo) => store.saveDays(masjid.id, [{ ...day, photo }]));
      else await store.saveDays(masjid.id, [{ ...day, photo: fromBoard ? data.existing?.photo : null }]);
      return 'saved';
    } catch {
      return 'failed';
    } finally {
      setSaving(false);
    }
  }

  const iqamasOf = (d: DayDraft) => Object.entries(data.times.iqamasFor(
    date, Object.fromEntries(ADHANS.flatMap((e) => (d.times[e] === undefined ? [] : [[e, d.times[e]]]))),
  )) as [Field, { at: WallMinutes }][];
  // Never over a time that is there.
  const missing = iqamasOf(draft).filter(([field]) => draft.times[field] === undefined);
  /** An Iqama the app filled in follows its Adhan when that changes. One the user has touched stays as it is. */
  const refill = (d: DayDraft, kept: readonly Field[]): DayDraft => {
    const times = { ...d.times };
    const now = new Map(iqamasOf(d));
    for (const field of kept) {
      const found = now.get(field);
      if (found) times[field] = found.at;
      else delete times[field];
    }
    return { ...d, times };
  };
  const { history, iqamaRules } = data.times.facts;
  const known = Object.keys(iqamaRules).length > 0 || history.some((d) => d.date !== date && Object.keys(d.iqama).length > 0);

  const fromCalc = initial.calculated;
  const pickAdhan = partialTimes(draft).adhan ?? {};
  if (draft.estimatedAdhans.includes('fajr')) delete pickAdhan.fajr;

  return {
    draft, errors, warnings, warningsSeen, saving, save, scan,
    /** The photo these saved times were read from. */
    savedPhoto: fromBoard && !scan ? data.existing?.photo ?? null : null,
    /** Puts in the app's own guess, marked as one. */
    estimate: (field: AdhanEvent, at: WallMinutes) =>
      setDraft((d) => refill({ ...d, times: { ...d.times, [field]: at }, estimatedAdhans: [...d.estimatedAdhans.filter((e) => e !== field), field] }, filled)),
    copiedDate: initial.copied?.date ?? null,
    dirty: !sameDraft(draft, initial.saved),
    startedFromCalculation: fromCalc !== null && fromCalc.draft.estimatedAdhans.length > 0,
    calculationIncomplete: fromCalc !== null && fromCalc.draft.estimatedAdhans.length < ADHANS.length,
    /** Fields left empty because the sun does not get low enough, and whether any others are empty too. */
    sunTooHigh: fromCalc?.sunTooHigh ?? [],
    otherTimesMissing: fromCalc !== null && ADHANS.some((e) => fromCalc.draft.times[e] === undefined && !fromCalc.sunTooHigh.includes(e)),
    pickContext: { adhan: pickAdhan, nextFajr: confirmedNextFajr(data) },
    set: (field: Field, at: WallMinutes | undefined) => {
      const kept = filled.filter((x) => x !== field);
      setFilled(kept);
      setDraft((d) => refill(setTime(d, field, at), kept));
    },
    filled,
    /** Null where there is nothing to work an Iqama out from, or none is missing. */
    iqamas: known && PRAYERS.some((p) => draft.times[`${p}Iqama`] === undefined) ? {
      count: missing.length,
      fill: () => {
        const fields = missing.map(([field]) => field);
        setFilled((f) => [...f, ...fields]);
        setDraft((d) => ({
          ...d, times: { ...d.times, ...Object.fromEntries(missing.map(([field, { at }]) => [field, at])) },
          fromEstimate: [...(d.fromEstimate ?? []).filter((f) => !fields.includes(f)), ...fields],
        }));
      },
    } : null,
    /** Fills the editor only. Nothing is saved. */
    fillFrom: (day: StoredDay) => {
      setDraft(draftFromDay(day, date));
      setFilled([]);
      setSource('copy');
      setCopiedFrom(day);
      setShownWarnings(null);
    },
  };
}
