import type { Moment, Next } from '@/core/next';
import type { Prayer, ServiceDate } from '@/core/types';
import { dateParts } from '@/core/zone';
import { useLocale } from '@/i18n';

import { daysApart } from './estimate';

/** "in 1 hour 12 minutes". `about` when the time counted to is the app's own. */
export function useCountdown() {
  const { t } = useLocale();
  return (minutes: number, about: boolean) => {
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    const h = hours > 0 ? t('duration.hours', { count: hours }) : '';
    const m = rest > 0 ? t('duration.minutes', { count: rest }) : '';
    return t(about ? 'home.inAbout' : 'home.in', { duration: h && m ? t('duration.both', { hours: h, minutes: m }) : h || m });
  };
}

/** Says so when the next known time is not the next prayer. */
export function useSkips() {
  const { t, list } = useLocale();
  return (skips: Prayer[]) => (skips.length === 0 ? null : t('home.skips', { prayers: list(skips.map((p) => t(`prayer.${p}`))) }));
}

/** "22 Dec", with the year when it is another season's. Arabic months have no short names. */
export function useShortDate() {
  const { language } = useLocale();
  return (date: ServiceDate, near: ServiceDate) => {
    const { day, month: name, year } = dateParts(date, language);
    const month = language === 'en' ? name.slice(0, 3) : name;
    return daysApart(date, near) > 180 ? `${day} ${month} ${year}` : `${day} ${month}`;
  };
}

/** The whole headline in one breath, with AM or PM and everything the screen shows by colour or line. */
export function useSpokenNext() {
  const { t, list, formatTime } = useLocale();
  const countdown = useCountdown();
  const skips = useSkips();
  return ({ moment, when, minutes, skips: skipped }: Extract<Next, { kind: 'next' }>) =>
    list([
      t(`field.${moment.field}`), when === 'tomorrow' && t('home.tomorrow'), formatTime(moment.at),
      moment.estimated && t('time.estimate'), countdown(minutes, moment.estimated), skips(skipped),
    ]);
}

export const momentKey = (moment: Moment) => `${moment.date}${moment.field}`;
