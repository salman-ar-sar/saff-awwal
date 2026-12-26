import { requireOptionalNativeModule } from 'expo-modules-core';

import { latestWins } from '@/core/alerts';
import type { Clock } from '@/core/time';
import type { EpochMs, WidgetKind, WidgetPort, WidgetSnapshot } from '@/core/types';
import { buildWidget, type WidgetWords } from '@/core/widget';
import { zone } from '@/core/zone';
import type { AppSettings, MasjidStore } from '@/data/contract';
import { translator } from '@/i18n/translate';
import type { Language } from '@/i18n/types';

import { resolveDays } from './resolved-days';

/** modules/widget, both phones. Missing in tests and in builds made before it. */
const native = requireOptionalNativeModule<{
  publish(snapshot: string | null): Promise<void>;
  canPin(): Promise<boolean>;
  pin(kind: WidgetKind): Promise<void>;
}>('SaffWidget');

export const widgetPort: WidgetPort = {
  publish: async (snapshot) => native?.publish(snapshot && JSON.stringify(snapshot)),
  canPin: async () => native?.canPin() ?? false,
  pin: async (kind) => native?.pin(kind),
};

/** Yesterday, whose Isha can fall after midnight, today and a week. */
const DAYS = 9;

export interface WidgetDeps {
  now(): EpochMs;
  language(setting: AppSettings['language']): Language;
  uses24h(): boolean;
  port?: Pick<WidgetPort, 'publish'>;
}

export function widgetWords(language: Language): WidgetWords {
  const t = translator(language);
  const list: WidgetWords['list'] = (parts) => parts.filter(Boolean).join(t('list.separator'));
  return {
    text: {
      adhan: t('column.adhan'), iqama: t('column.iqama'), estimate: t('time.estimate'), stale: t('widget.stale'),
      in: t('home.in', { duration: '%s' }), inAbout: t('home.inAbout', { duration: '%s' }),
    },
    tomorrow: t('home.tomorrow'),
    prayer: (p) => t(`prayer.${p}`),
    field: (f) => t(`field.${f}`),
    friday: (f) => t(`field.${f}.short`),
    hijri: ({ day, month, year }) => t('hijri.date', { day, month: t(`hijri.month.${month as 1}`), year }),
    skips: (prayers) => t('home.skips', { prayers: list(prayers.map((p) => t(`prayer.${p}`))) }),
    list,
  };
}

async function snapshot(store: MasjidStore, deps: WidgetDeps): Promise<WidgetSnapshot | null> {
  const settings = await store.settings();
  const masjid = settings.activeMasjidId ? await store.getMasjid(settings.activeMasjidId) : null;
  if (!masjid) return null;
  const now = deps.now();
  const lang = deps.language(settings.language);
  const clock: Clock = settings.timeFormat !== 'system' ? settings.timeFormat : deps.uses24h() ? '24h' : '12h';
  return buildWidget({
    masjid: (lang === 'ar' && masjid.nameAr) || masjid.name,
    days: await resolveDays(store, masjid.id, zone.addDays(zone.today(masjid.timezone, now), -1), DAYS),
    hijri: { offset: masjid.hijriOffset, advanceAtMaghrib: masjid.hijriAdvanceAtMaghrib },
    now, lang, clock, words: widgetWords(lang),
  });
}

/**
 * Gives the widgets the times as they now are. Call it after every saved change, at each start and return to the app,
 * and from the background top-up. Never rejects: on a failure the widgets keep what they have, which is still dated.
 */
export function createWidgetPublisher(deps: WidgetDeps): (store: MasjidStore) => Promise<void> {
  const run = latestWins(async (store: MasjidStore, superseded) => {
    const next = await snapshot(store, deps);
    if (!superseded()) await (deps.port ?? widgetPort).publish(next);
  });
  return (store) => run(store).catch(() => undefined);
}
