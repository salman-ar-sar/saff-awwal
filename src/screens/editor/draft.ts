import { isGuess, timeOf } from '@/core/next';
import { gapMinutes } from '@/core/validate';
import { zone } from '@/core/zone';
import type { AdhanEvent, ConfirmedDay, IssueCode, PartialTimes, Prayer, ResolvedDay, SaveDay, ServiceDate, TimetableSource } from '@/core/types';
import type { DayDraft } from '@/data/contract';

export type Field = keyof DayDraft['times'];
export type Times = DayDraft['times'];

export const ADHANS: readonly AdhanEvent[] = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'];
export const PRAYERS: readonly Prayer[] = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
/** As a masjid's board has them, and so the order they are typed in. */
export const BOARD_ORDER: readonly Field[] = [...PRAYERS.flatMap((p): Field[] => [p, `${p}Iqama`]), 'sunrise', 'khutbah', 'jumuahSalah'];
export const isAdhan = (field: Field): field is AdhanEvent => (ADHANS as readonly string[]).includes(field);

export const emptyDraft = (date: ServiceDate): DayDraft => ({ date, times: {}, estimatedAdhans: [] });

export function draftFromDay(day: ConfirmedDay, date: ServiceDate = day.date): DayDraft {
  const times: Times = { ...day.adhan };
  for (const p of PRAYERS) if (day.iqama[p] !== undefined) times[`${p}Iqama`] = day.iqama[p];
  if (day.khutbah !== undefined) times.khutbah = day.khutbah;
  if (day.jumuahSalah !== undefined) times.jumuahSalah = day.jumuahSalah;
  return { date, times, estimatedAdhans: [...day.estimatedAdhans], ...(day.fromEstimate && { fromEstimate: [...day.fromEstimate] }) };
}

/** Every time a resolved day shows. Only its Adhans can carry the mark of an estimate. */
export function draftFromResolved(day: ResolvedDay): DayDraft {
  const times: Times = {};
  for (const field of BOARD_ORDER) {
    const time = timeOf(day, field);
    if (time) times[field] = time.at;
  }
  return { date: day.date, times, estimatedAdhans: ADHANS.filter((e) => isGuess(day.adhan[e])) };
}

/** The app's own Adhans to start from, marked. Its Iqamas stay out: a saved day has no way to say they were a guess. */
export function draftFromGuess(day: ResolvedDay): DayDraft {
  const kept = ADHANS.filter((e) => (day.adhan[e]?.at ?? -1) >= 0); // the day cannot hold a Fajr before midnight
  return { date: day.date, times: Object.fromEntries(kept.map((e) => [e, day.adhan[e]!.at])), estimatedAdhans: kept };
}

export function partialTimes({ times }: DayDraft): PartialTimes {
  const adhan: PartialTimes['adhan'] = {};
  const iqama: PartialTimes['iqama'] = {};
  for (const e of ADHANS) if (times[e] !== undefined) adhan[e] = times[e];
  for (const p of PRAYERS) if (times[`${p}Iqama`] !== undefined) iqama[p] = times[`${p}Iqama`];
  return { adhan, iqama, khutbah: times.khutbah, jumuahSalah: times.jumuahSalah };
}

/** A time the user sets is theirs, even when it equals the estimate: that is how an estimate is confirmed. */
export function setTime(draft: DayDraft, field: Field, at: number | undefined): DayDraft {
  const times = { ...draft.times };
  if (at === undefined) delete times[field];
  else times[field] = at;
  return {
    ...draft, times, estimatedAdhans: draft.estimatedAdhans.filter((e) => e !== field),
    ...(draft.fromEstimate && { fromEstimate: draft.fromEstimate.filter((f) => f !== field) }),
  };
}

/** Null while an Adhan is missing: a day is saved whole or not at all. */
export function toSaveDay(draft: DayDraft, source: TimetableSource, acceptedWarnings: IssueCode[]): SaveDay | null {
  const { times } = draft;
  const { fajr, sunrise, dhuhr, asr, maghrib, isha } = times;
  if (fajr === undefined || sunrise === undefined || dhuhr === undefined || asr === undefined || maghrib === undefined || isha === undefined) return null;
  const fromEstimate = draft.fromEstimate?.filter((f) => times[f] !== undefined);
  const iqama: SaveDay['iqama'] = {};
  for (const p of PRAYERS) if (times[`${p}Iqama`] !== undefined) iqama[p] = times[`${p}Iqama`];
  return {
    date: draft.date,
    adhan: { fajr, sunrise, dhuhr, asr, maghrib, isha },
    iqama,
    ...(times.khutbah !== undefined && { khutbah: times.khutbah }),
    ...(times.jumuahSalah !== undefined && { jumuahSalah: times.jumuahSalah }),
    // Every Adhan still the app's own guess: say so in the source as well.
    source: draft.estimatedAdhans.length === ADHANS.length ? 'estimate_confirmed' : source,
    estimatedAdhans: draft.estimatedAdhans,
    ...(fromEstimate?.length && { fromEstimate }),
    acceptedWarnings,
    ifExists: 'replace',
  };
}

const FROM: Partial<Record<Field, Field>> = { ...Object.fromEntries(PRAYERS.map((p) => [`${p}Iqama`, p])), jumuahSalah: 'khutbah' };

/** For "20 min" under an Iqama. Nothing for a negative gap: that is an error, shown as one. */
export function gapFor(field: Field, times: Times, date: ServiceDate, tz: string) {
  const from = FROM[field];
  const start = from && times[from];
  const end = times[field];
  if (start === undefined || end === undefined) return null;
  const minutes = gapMinutes(date, tz, start, end);
  return minutes < 0 ? null : { minutes, from: from === 'khutbah' ? ('khutbah' as const) : ('adhan' as const) };
}

export const isEmpty = (draft: DayDraft) => Object.keys(draft.times).length === 0;

export function sameDraft(a: DayDraft, b: DayDraft): boolean {
  const keys = new Set([...Object.keys(a.times), ...Object.keys(b.times)] as Field[]);
  return [...keys].every((k) => a.times[k] === b.times[k])
    && [...a.estimatedAdhans].sort().join() === [...b.estimatedAdhans].sort().join();
}

/** The clock time that many minutes after the Adhan. Undefined where the field is no Iqama or its Adhan is missing. */
export function iqamaAfter(field: Field, minutes: number, times: Times, date: ServiceDate, tz: string): number | undefined {
  const prayer = PRAYERS.find((p) => field === `${p}Iqama`), start = prayer && times[prayer];
  return start === undefined ? undefined : zone.toWall(date, zone.toInstant(date, start, tz) + minutes * 60_000, tz);
}
