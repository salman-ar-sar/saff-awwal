import { calculate, toMinute } from '../calc';
import { toHijri } from '../hijri';
import type {
  AdhanEvent, ConfirmedDay, Fit, Issue, IqamaTarget, MasjidFacts, OverrideField, Prayer, Provenance, ResolvedDay,
  ServiceDate, Timed, WallMinutes,
} from '../types';
import { validator } from '../validate';
import { zone } from '../zone';
import { nearestTo, sourcesFor } from './nearest';
import { EVENTS, MINUTE, inRamadan, learnable, nightRuleKnown, placeOf, sunTimes, type Instants, type Place } from './sun';

const PRAYERS: readonly Prayer[] = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
const LOW = 0.5; // confidence below this is shown as low
const FADE_DAYS = 90; // about 45 days from the nearest date, an estimate is on the edge of low

// Home, reminders and widgets resolve many days from the same facts, so the look-ups are made once for each set.
// Facts and fits are never changed in place: a change is a new object.
interface Lookup { day: Map<ServiceDate, ConfirmedDay>; learn: ConfirmedDay[]; override: Map<string, WallMinutes> }
const lookups = new WeakMap<MasjidFacts, Lookup>();
const offsetsByPrayer = new WeakMap<Fit, Record<AdhanEvent, Fit['offsetsSec']>>();

function lookupOf(m: MasjidFacts): Lookup {
  let found = lookups.get(m);
  if (!found) {
    found = {
      day: new Map(m.history.map((d) => [d.date, d])),
      learn: learnable(m),
      override: new Map(m.overrides.map((o) => [`${o.date} ${o.field}`, o.at])),
    };
    lookups.set(m, found);
  }
  return found;
}
function offsetsOf(fit: Fit): Record<AdhanEvent, Fit['offsetsSec']> {
  let found = offsetsByPrayer.get(fit);
  if (!found) {
    found = { fajr: [], sunrise: [], dhuhr: [], asr: [], maghrib: [], isha: [] };
    for (const o of [...fit.offsetsSec].sort((a, b) => (a.date < b.date ? -1 : 1))) found[o.prayer].push(o);
    offsetsByPrayer.set(fit, found);
  }
  return found;
}

const CALCULATED: Provenance = { kind: 'calculated' };
const RULE: Provenance = { kind: 'rule' };
const estimate = (from: ServiceDate[], confidence: number, low = false): Provenance =>
  ({ kind: 'estimate', from, confidence: Math.round(confidence * 100) / 100, low: low || confidence < LOW });
const fade = (days: number) => Math.exp(-days / FADE_DAYS);

export function resolve(m: MasjidFacts, fit: Fit, date: ServiceDate): ResolvedDay {
  const { override, day: saved, learn } = lookupOf(m);
  const tz = m.timezone;
  const place = placeOf(m);
  const day = saved.get(date);
  const issues: Issue[] = [];

  const at = (wall: WallMinutes, from: Provenance): Timed => ({ at: wall, instant: zone.toInstant(date, wall, tz), from });
  const moved = (t: Timed, ms: number, from = t.from): Timed => ({ at: zone.toWall(date, t.instant + ms, tz), instant: t.instant + ms, from });
  const overridden = (field: OverrideField): Timed | null => {
    const wall = override.get(`${date} ${field}`);
    return wall === undefined ? null : at(wall, { kind: 'override' });
  };

  const adhan = adhansOf(m, fit, place, date);

  /** A clock time that a rule or a pattern puts before the Adhan is not a prayer time. It is left out, with the reason. */
  const notBefore = (p: Prayer, iqama: Timed): Timed | null => {
    const early = Math.max((adhan[p]!.instant - iqama.instant) / MINUTE, adhan[p]!.at - iqama.at);
    if (early <= 0) return iqama;
    issues.push({ code: 'iqama_before_adhan', severity: 'block', field: `${p}Iqama`, params: { minutes: early } });
    return null;
  };

  const iqamaOf = (p: Prayer): Timed | null => {
    const own = overridden(`${p}Iqama`);
    if (own) return own;
    const start = adhan[p];
    const rule = m.iqamaRules[p];
    const board = day?.iqama[p];
    if (board !== undefined) {
      const confirmed = at(board, { kind: 'confirmed' });
      if (start?.from.kind !== 'override') return confirmed;
      if (rule?.kind === 'fixed') return notBefore(p, confirmed);
      const by = start.instant - zone.toInstant(date, day!.adhan[p], tz);
      return by === 0 ? confirmed : moved(confirmed, by, estimate([date], 1));
    }
    if (!start || !place) return null;

    // Where the masjid follows a method, its Iqama rules were confirmed with it.
    const sure = m.follows !== null && !(start.from.kind === 'estimate' || start.from.kind === 'calculated');
    if (sure && rule?.kind === 'fixed') return notBefore(p, at(rule.at, RULE));
    if (sure && rule?.kind === 'gap' && rule.minutes !== null) return moved(start, rule.minutes * MINUTE, RULE);
    // An Iqama is no surer than the Adhan it follows.
    const [confidence, low] = start.from.kind === 'estimate' ? [start.from.confidence, start.from.low] : start.from.kind === 'calculated' ? [0.3, true] : [1, false];
    if (rule?.kind === 'fixed') {
      const seen = nearestTo(learn.filter((d) => d.iqama[p] === rule.at), date);
      return notBefore(p, at(rule.at, estimate(seen ? [seen.item.date] : [], 0.9)));
    }
    if (rule && rule.minutes !== null) return moved(start, rule.minutes * MINUTE, estimate([], confidence, low));
    const withIqama = learn.filter((d) => d.iqama[p] !== undefined);
    // A gap from an Adhan the board did not show is only used if there is no other.
    const near = nearestTo(withIqama.filter((d) => !d.estimatedAdhans.includes(p)), date) ?? nearestTo(withIqama, date);
    if (!near) return null;
    const { date: source, adhan: a, iqama: i } = near.item;
    const gap = zone.toInstant(source, i[p]!, tz) - zone.toInstant(source, a[p], tz);
    return moved(start, gap, estimate([source], Math.min(confidence, fade(near.away)), low));
  };

  /** Around a clock change, last week's Khutbah can fall before Dhuhr. Left out, unless this masjid is known to do that. */
  const notBeforeDhuhr = (field: 'khutbah' | 'jumuahSalah', time: Timed): Timed | null => {
    if (!adhan.dhuhr || time.instant >= adhan.dhuhr.instant || learn.some((d) => d[field] !== undefined && d[field] < d.adhan.dhuhr)) return time;
    issues.push({ code: 'iqama_before_adhan', severity: 'block', field, params: { minutes: Math.round((adhan.dhuhr.instant - time.instant) / MINUTE) } });
    return null;
  };

  const fridayTime = (field: Extract<IqamaTarget, 'khutbah' | 'jumuahSalah'>): Timed | null => {
    const own = overridden(field);
    if (own) return own;
    if (day?.[field] !== undefined) return at(day[field], { kind: 'confirmed' });
    if (!place) return null;
    const rule = m.iqamaRules[field];
    if (rule?.kind === 'fixed') {
      if (m.follows) return notBeforeDhuhr(field, at(rule.at, RULE));
      const seen = nearestTo(learn.filter((d) => d[field] === rule.at), date);
      return notBeforeDhuhr(field, at(rule.at, estimate(seen ? [seen.item.date] : [], 0.9)));
    }
    const near = nearestTo(learn.filter((d) => d[field] !== undefined), date);
    return near && notBeforeDhuhr(field, at(near.item[field]!, estimate([near.item.date], fade(near.away))));
  };

  const iqama = Object.fromEntries(PRAYERS.map((p) => [p, iqamaOf(p)])) as ResolvedDay['iqama'];
  const jumuah = zone.isFriday(date) ? { khutbah: fridayTime('khutbah'), salah: fridayTime('jumuahSalah') } : null;

  const hijri = toHijri(date, m.hijri.offset);
  let ramadan: ResolvedDay['ramadan'] = null;
  const fasting = hijri?.month === 9;
  // Taraweeh is prayed on the evening before a fast: the last of Sha'ban has it, the eve of Eid does not.
  const beforeFast = toHijri(zone.addDays(date, 1), m.hijri.offset)?.month === 9;
  const { suhoorBeforeFajr, taraweeh: usual, preview } = m.ramadan;
  if (fasting || beforeFast || preview) {
    const nightly = beforeFast || (preview && !fasting);
    let taraweeh = nightly ? overridden('taraweeh') : null;
    if (nightly && !taraweeh && usual && adhan.isha) {
      taraweeh = usual.kind === 'after_isha' ? moved(adhan.isha, usual.minutes * MINUTE) : at(usual.minutes, { kind: 'confirmed' });
      if (taraweeh.instant < adhan.isha.instant) {
        issues.push({ code: 'out_of_order', severity: 'warn', field: 'taraweeh', params: { after: 'isha' } });
        taraweeh = null;
      }
    }
    const day = fasting || preview;
    ramadan = {
      suhoorEnds: day && adhan.fajr ? moved(adhan.fajr, -suhoorBeforeFajr * MINUTE) : null, iftar: day ? adhan.maghrib : null, taraweeh,
    };
  }

  const walls = <K extends string>(times: Record<K, Timed | null>) =>
    Object.fromEntries(Object.entries<Timed | null>(times).map(([k, t]) => [k, t?.at ?? null])) as Record<K, WallMinutes | null>;
  const nextFajr = iqama.isha && adhansOf(m, fit, place, zone.addDays(date, 1), ['fajr']).fajr;
  const found = validator.check({
    date, tz,
    draft: { adhan: walls(adhan), iqama: walls(iqama), khutbah: jumuah?.khutbah?.at ?? null, jumuahSalah: jumuah?.salah?.at ?? null },
    nearest: null, // jumps were settled when the days were saved
    calculated: { draftDate: {}, nearestDate: null },
    nextFajr: nextFajr ? zone.toWall(date, nextFajr.instant, tz) : null,
  });
  // A null time already says it is missing, and a Fajr before midnight is not.
  issues.push(...found.filter((i) => i.code !== 'missing_adhan'));

  return { masjidId: m.id, date, timezone: tz, hijri, adhan, iqama, jumuah, ramadan, issues };
}

function adhansOf(m: MasjidFacts, fit: Fit, place: Place | null, date: ServiceDate, events = EVENTS): ResolvedDay['adhan'] {
  const { override, day: saved } = lookupOf(m);
  const tz = m.timezone;
  const day = saved.get(date);
  let sun: Instants | null = null;
  let tooHigh: AdhanEvent[] | null = null;
  const sunNow = (where: Place) => (sun ??= sunTimes(m, where, fit.settings, date));
  const sunTooHigh = (where: Place, on: ServiceDate) => calculate({ date: on, ...where, tz, settings: fit.settings }).sunTooHigh;
  const tooHighNow = (where: Place) => (tooHigh ??= sunTooHigh(where, date));

  const live = (e: AdhanEvent): Timed | null => {
    if (!place) return null;
    const t = sunNow(place)[e];
    if (t === null) return null;
    const offsets = offsetsOf(fit)[e];
    const source = sourcesFor(offsets, date);
    const twilight = e === 'fajr' || e === 'isha';
    if (m.follows) {
      if (twilight && !nightRuleKnown(m, m.follows.method) && tooHighNow(place).includes(e)) return null;
      return { ...toMinute(date, t + m.follows.minutes[e] * MINUTE, tz, fit.settings.method), from: RULE };
    }
    if (!source) {
      // The angle is never reached and nothing says what this masjid does about it: blank, not a guess.
      if (twilight && !m.choices.highLatitude && tooHighNow(place).includes(e)) return null;
      return { ...toMinute(date, t, tz, fit.settings.method), from: CALCULATED };
    }
    const offset = source.parts.reduce((sum, p) => sum + p.item.sec * p.weight, 0) * 1000;
    const from = source.parts.map((p) => p.item.date);

    let confidence = fade(source.away) * Math.min(1, 0.6 + 0.1 * offsets.length) * (fit.consistent[e] ? 1 : 0.6);
    let low = !fit.consistent[e];
    if (e === 'isha' && fit.settings.method === 'umm_al_qura') {
      const now = inRamadan(m, date);
      if (from.some((d) => inRamadan(m, d) !== now)) low = true;
    }
    // Winter dates do not show what a masjid does on nights when the angle is not reached.
    if (twilight && tooHighNow(place).includes(e) && !from.some((d) => sunTooHigh(place, d).includes(e))) low = true;
    if (low) confidence = Math.min(confidence, LOW);
    return { ...toMinute(date, t + offset, tz, 'nearest'), from: estimate(from, confidence, low) };
  };

  const one = (e: AdhanEvent): Timed | null => {
    const at = (wall: WallMinutes, from: Provenance): Timed => ({ at: wall, instant: zone.toInstant(date, wall, tz), from });
    const own = override.get(`${date} ${e}`);
    if (own !== undefined) return at(own, { kind: 'override' });
    if (!day) return live(e);
    if (!day.estimatedAdhans.includes(e)) return at(day.adhan[e], { kind: 'confirmed' });
    // The board was blank here. The saved time stays, because the day was checked with it, but it is still an estimate.
    return at(day.adhan[e], live(e)?.from ?? estimate([], 0, true));
  };
  const adhan = { fajr: null, sunrise: null, dhuhr: null, asr: null, maghrib: null, isha: null } as ResolvedDay['adhan'];
  for (const e of events) adhan[e] = one(e);
  return adhan;
}
