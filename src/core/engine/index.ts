import type { MasjidFacts, Prayer, PrayerEngine } from '../types';
import { zone } from '../zone';
import { fit } from './fit';
import { resolve } from './resolve';
import { MINUTE, learnable } from './sun';

export { FIT_VERSION } from './fit';
export { matchMethod, printedIqamas, type MethodMatch, type PrintedDay, type PrintedIqamas } from './match';
export { ramadanIshaOn } from './sun';

const PRAYERS: readonly Prayer[] = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
const DATES = 3; // the same clock time on this many dates in a row, with the Adhan moving under it
const MOVED = 3; // minutes

/** Prayers whose Iqama looks like a fixed clock time. Not offered where a rule is already fixed or the offer was dismissed. */
function suggestFixedIqama(m: MasjidFacts): ReturnType<PrayerEngine['suggestFixedIqama']> {
  const days = learnable(m);
  return PRAYERS.flatMap((prayer) => {
    const rule = m.iqamaRules[prayer];
    if (rule?.kind === 'fixed' || rule?.suggestionDismissedAt) return [];
    const shown = days.filter((d) => d.iqama[prayer] !== undefined && !d.estimatedAdhans.includes(prayer));
    const at = shown[shown.length - 1]?.iqama[prayer];
    if (at === undefined) return [];
    const other = shown.map((d) => d.iqama[prayer] === at).lastIndexOf(false);
    const same = shown.slice(other + 1); // a masjid changes its fixed times with the season: only the latest run counts
    const gaps = same.map((d) => (zone.toInstant(d.date, at, m.timezone) - zone.toInstant(d.date, d.adhan[prayer], m.timezone)) / MINUTE);
    if (same.length < DATES || Math.max(...gaps) - Math.min(...gaps) < MOVED) return [];
    return [{ prayer, at, dates: same.map((d) => d.date) }];
  });
}

export const engine: PrayerEngine = { fit, resolve, suggestFixedIqama };
