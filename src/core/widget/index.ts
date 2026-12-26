import { hijriAt } from '../hijri';
import { findNext, isGuess, moments, timeOf, type DayField, type Next } from '../next';
import { boardParts, formatTime, type Clock } from '../time';
import type {
  EpochMs, HijriDate, MasjidFacts, Prayer, ResolvedDay, ServiceDate, WidgetEntry, WidgetRow, WidgetSnapshot, WidgetTime,
} from '../types';
import { dateParts, zone, type Lang } from '../zone';

/** The words, from the app layer, which knows the language. */
export interface WidgetWords {
  text: WidgetSnapshot['text'];
  tomorrow: string;
  prayer(prayer: Prayer | 'sunrise'): string;
  field(field: DayField): string;
  friday(field: 'khutbah' | 'jumuahSalah'): string;
  hijri(date: HijriDate): string;
  skips(prayers: Prayer[]): string;
  list(parts: (string | null | false)[]): string;
}

export interface WidgetInput {
  masjid: string;
  /** One date after another: yesterday, whose Isha can fall after midnight, today, and those ahead. */
  days: ResolvedDay[];
  hijri: MasjidFacts['hijri'];
  now: EpochMs;
  lang: Lang;
  clock: Clock;
  words: WidgetWords;
}

/** Six dates with every time and a Friday need about 90. The widgets read all of it at each change. */
const MAX_ENTRIES = 120;
const MAX_NAME = 80;
const PRAYERS: readonly Prayer[] = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];

/**
 * What the widgets show from now until the times run out, with an entry for each moment something on them changes. The
 * last date is only looked ahead to: it has no tomorrow here, so its own times could mislead.
 */
export function buildWidget({ masjid, days, hijri, now, lang, clock, words }: WidgetInput): WidgetSnapshot {
  const [yesterday, first] = days;
  if (!yesterday || !first) throw new RangeError('The widget needs yesterday and today');
  const tz = first.timezone;
  const format = { lang, clock };
  const midnight = (date: ServiceDate) => zone.toInstant(date, 0, tz);
  const start = midnight(first.date);
  const end = midnight(days[days.length - 1]!.date);

  const changes = [...new Set([...days.slice(1).map((d) => midnight(d.date)), ...days.flatMap(moments).map((m) => m.instant)])]
    .filter((at) => at >= start && at < end)
    .sort((a, b) => a - b);
  const running = changes.findLastIndex((at) => at <= now);

  const tables: WidgetRow[][] = [];
  const tableOf = new Map<ServiceDate, number>();
  const table = (day: ResolvedDay) => {
    const known = tableOf.get(day.date) ?? tables.push(rowsOf(day)) - 1;
    tableOf.set(day.date, known);
    return known;
  };

  const board = (day: ResolvedDay, field: DayField): WidgetTime => {
    const time = timeOf(day, field);
    if (!time) return { text: '–', note: null, estimated: false };
    const { time: text, period } = boardParts(field, time.at, format);
    return { text, note: period, estimated: isGuess(time) };
  };
  const say = (day: ResolvedDay, field: DayField) => {
    const time = timeOf(day, field);
    return time && words.list([words.field(field), formatTime(time.at, format), isGuess(time) && words.text.estimate]);
  };

  function rowsOf(day: ResolvedDay): WidgetRow[] {
    const prayer = (p: Prayer): WidgetRow => ({
      name: words.prayer(p), adhan: board(day, p), iqama: board(day, `${p}Iqama`), minor: false,
      spoken: words.list([say(day, p), say(day, `${p}Iqama`)]) || words.prayer(p),
    });
    const friday = (['khutbah', 'jumuahSalah'] as const).filter((field) => timeOf(day, field)).map((field): WidgetRow => ({
      name: words.friday(field), adhan: null, iqama: board(day, field), minor: false, spoken: say(day, field) ?? '',
    }));
    const sunrise: WidgetRow[] = day.adhan.sunrise
      ? [{ name: words.prayer('sunrise'), adhan: board(day, 'sunrise'), iqama: null, minor: true, spoken: say(day, 'sunrise') ?? '' }] : [];
    return [prayer('fajr'), ...sunrise, prayer('dhuhr'), ...friday, prayer('asr'), prayer('maghrib'), prayer('isha')];
  }

  function rowOf(day: ResolvedDay, field: DayField): number {
    const shown: (DayField | null)[] = [
      'fajr', day.adhan.sunrise && 'sunrise', 'dhuhr', ...(['khutbah', 'jumuahSalah'] as const).map((f) => timeOf(day, f) && f), 'asr', 'maghrib', 'isha',
    ];
    return shown.filter((f) => f !== null).findIndex((f) => f === field || field === `${f}Iqama`);
  }

  function entryAt(from: EpochMs, today: ResolvedDay, next: Extract<Next, { kind: 'next' }>): WidgetEntry {
    const { moment, day, when } = next;
    const { text: nextTimeText, note: nextNote } = board(day, moment.field);
    const { weekday, day: number, month } = dateParts(today.date, lang);
    const evening = hijriAt(today.date, from, today.adhan.maghrib?.instant ?? null, hijri);
    const prayer = PRAYERS.find((p) => p === moment.field);
    const after = prayer && timeOf(day, `${prayer}Iqama`) ? board(day, `${prayer}Iqama`) : null;
    const dayLabel = when === 'today' ? null : when === 'tomorrow' ? words.tomorrow : dateParts(day.date, lang).weekday;
    const skips = next.skips.length > 0 ? words.skips(next.skips) : null;
    return {
      from, gregorian: `${weekday} ${number} ${month}`, hijri: evening ? words.hijri(evening) : '',
      nextLabel: words.field(moment.field), nextAt: moment.instant, nextTimeText, nextNote, nextEstimated: moment.estimated,
      iqamaText: after && [words.text.iqama, after.text, after.note].filter(Boolean).join(' '), iqamaEstimated: after?.estimated ?? false,
      skips, day: table(day), row: rowOf(day, moment.field), dayLabel,
      spoken: words.list([
        words.field(moment.field), when === 'tomorrow' && words.tomorrow, formatTime(moment.at, format), moment.estimated && words.text.estimate,
        after && prayer ? say(day, `${prayer}Iqama`) : null, skips,
      ]),
    };
  }

  const entries: WidgetEntry[] = [];
  let staleAfter = end;
  for (const from of running < 0 ? [] : changes.slice(running)) {
    const i = days.findIndex((d) => d.date === zone.today(tz, from));
    const next = findNext({ yesterday: days[i - 1]!, today: days[i]!, tomorrow: days[i + 1]! }, from);
    // Something unknown comes first. Whatever is saved for later would look like the next prayer.
    if (next.kind === 'ask' || entries.length === MAX_ENTRIES) {
      staleAfter = from;
      break;
    }
    entries.push(entryAt(from, days[i]!, next));
  }
  return {
    v: 1, masjid: [...masjid].slice(0, MAX_NAME).join(''), rtl: lang === 'ar',
    staleAfter: running < 0 ? start : staleAfter, text: words.text, entries, days: tables,
  };
}
