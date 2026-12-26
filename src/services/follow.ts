import { matchMethod, printedIqamas, type MethodMatch, type PrintedDay, type PrintedIqamas } from '@/core/engine';
import type { AdhanEvent, DayField, IqamaTarget, MasjidFacts, OverrideField, Prayer, ServiceDate, WallMinutes } from '@/core/types';
import type { MasjidStore } from '@/data/contract';

export interface FollowOffer { match: MethodMatch; iqamas: PrintedIqamas }

/** What the masjid itself showed on saved dates. Times the app worked out are no evidence. */
function savedDays({ history }: MasjidFacts): PrintedDay[] {
  return history.filter((d) => d.source !== 'estimate_confirmed').map((d) => {
    const own = (field: DayField) => !d.fromEstimate?.includes(field);
    const adhan = Object.entries(d.adhan).filter(([e]) => own(e as AdhanEvent) && !d.estimatedAdhans.includes(e as AdhanEvent));
    const iqama = Object.entries(d.iqama).filter(([p]) => own(`${p as Prayer}Iqama`));
    return {
      date: d.date, adhan: Object.fromEntries(adhan),
      iqama: {
        ...Object.fromEntries(iqama),
        ...(d.khutbah !== undefined && own('khutbah') && { khutbah: d.khutbah }),
        ...(d.jumuahSalah !== undefined && own('jumuahSalah') && { jumuahSalah: d.jumuahSalah }),
      },
    };
  });
}

/**
 * What to ask the user, or null where no published method gives every time: those of a timetable being checked, if
 * there is one, and those saved from boards before.
 */
export function followOffer(facts: MasjidFacts, timetable: readonly PrintedDay[] = []): FollowOffer | null {
  const dates = new Set(timetable.map((d) => d.date));
  const days = [...timetable, ...savedDays(facts).filter((d) => !dates.has(d.date))];
  const match = matchMethod(facts, days);
  return match && { match, iqamas: printedIqamas(facts, timetable.length > 0 ? timetable : days) };
}

const fieldOf = (target: IqamaTarget): OverrideField => (target === 'khutbah' || target === 'jumuahSalah' ? target : `${target}Iqama`);

/**
 * Saves the method and the Iqamas, and no timetable. Printed Iqamas that no rule gives are kept for their own dates,
 * from today on. A date that was saved or changed before stays as it is.
 */
export function follow(store: MasjidStore, facts: MasjidFacts, { match, iqamas }: FollowOffer, today: ServiceDate): Promise<void> {
  const saved = new Set(facts.history.map((d) => d.date));
  const changed = new Set(facts.overrides.map((o) => `${o.date} ${o.field}`));
  const days: Record<ServiceDate, Partial<Record<OverrideField, WallMinutes>>> = {};
  for (const { date, target, at } of iqamas.others) {
    const field = fieldOf(target);
    if (date < today || saved.has(date) || changed.has(`${date} ${field}`)) continue;
    (days[date] ??= {})[field] = at;
  }
  const { method, asr, minutes } = match;
  return store.follow(facts.id, { method, asr, minutes }, { rules: iqamas.rules, days });
}
