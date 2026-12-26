import { useCalendars } from 'expo-localization';
import { LocaleProvider as NavigationLocaleProvider } from 'expo-router';
import { createContext, use, useEffect, useMemo, useState, type ReactNode } from 'react';
import { View } from 'react-native';

import { boardParts, formatTime, type Clock } from '@/core/time';
import type { OverrideField, ServiceDate, WallMinutes } from '@/core/types';
import { dateParts, formatDate } from '@/core/zone';
import type { AppSettings } from '@/data/contract';

import { isRtl, resolveLanguage, setNextLaunchDirection } from './language';
import { translator, type Translate } from './translate';
import type { Language } from './types';

export interface Locale {
  language: Language;
  rtl: boolean;
  /** The user has picked another language, which appears after a restart. */
  restartNeeded: boolean;
  clock: Clock;
  t: Translate;
  /** Joins the parts of a label with the language's own comma, skipping empty ones. */
  list: (parts: (string | null | undefined | false)[]) => string;
  /** "Friday, 25 December 2026" */
  formatDate: (date: ServiceDate) => string;
  /** "Friday 25 December", for the eye. The year is added when it is not this one. Speak formatDate instead. */
  formatDay: (date: ServiceDate) => string;
  /** "4:05" as a board shows it, with AM or PM only where that is unusual. Speak formatTime instead. */
  boardTime: (field: OverrideField, at: WallMinutes) => string;
  /** "12:45 PM", with the next day named when a time passes midnight. */
  formatTime: (at: WallMinutes) => string;
}

const LocaleContext = createContext<Locale | null>(null);

/**
 * Text and layout direction change together, at launch. Switching only the words would leave Arabic in a
 * left-to-right layout until the next start.
 */
export function LocaleProvider({ settings, children }: { settings: AppSettings; children: ReactNode }) {
  const [language] = useState(() => resolveLanguage(settings.language));
  const wanted = resolveLanguage(settings.language);
  useEffect(() => setNextLaunchDirection(wanted), [wanted]);

  const deviceUses24h = useCalendars()[0]?.uses24hourClock ?? false;
  const clock = settings.timeFormat !== 'system' ? settings.timeFormat : deviceUses24h ? '24h' : '12h';
  const rtl = isRtl(language);
  const value = useMemo<Locale>(() => {
    const t = translator(language);
    return {
      language, rtl, clock, restartNeeded: wanted !== language, t,
      list: (parts) => parts.filter(Boolean).join(t('list.separator')),
      formatDate: (date) => formatDate(date, language),
      formatDay: (date) => {
        const { weekday, day, month, year } = dateParts(date, language);
        return [weekday, day, month, year !== String(new Date().getFullYear()) && year].filter(Boolean).join(' ');
      },
      boardTime: (field, at) => {
        const { time, period } = boardParts(field, at, { lang: language, clock });
        return period ? `${time} ${period}` : time;
      },
      formatTime: (at) => formatTime(at, { lang: language, clock }),
    };
  }, [language, rtl, clock, wanted]);
  return (
    <LocaleContext value={value}>
      <NavigationLocaleProvider direction={rtl ? 'rtl' : 'ltr'}>
        {/* Covers a first launch where the saved language and the phone's direction disagree. */}
        <View style={{ flex: 1, direction: rtl ? 'rtl' : 'ltr' }}>{children}</View>
      </NavigationLocaleProvider>
    </LocaleContext>
  );
}

export function useLocale(): Locale {
  const locale = use(LocaleContext);
  if (!locale) throw new Error('useLocale needs a LocaleProvider');
  return locale;
}
