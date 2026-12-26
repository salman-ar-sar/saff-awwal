import { getCalendars } from 'expo-localization';
import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

import { checkCustomSounds } from '@/alerts/custom-sounds';
import { ALERT_CAP, askPermission, createAlertPort, rearm } from '@/alerts/port';
import type { AlertReport } from '@/alerts/refresh';
import { resolveLanguage } from '@/i18n/language';

import { createReminders } from './reminders';
import { createWidgetPublisher } from './widget';

const asksItself = Platform.OS !== 'android' || Number(Platform.Version) >= 33;
const turnedOn = () => new File(Paths.document, 'reminders-on');
const lastReport = () => new File(Paths.document, 'reminders-report-1.json');

/** Facts about this phone, so they are files beside the database: not in it, and never in a backup. */
function attempt<T>(work: () => T, otherwise: T): T {
  try {
    return work();
  } catch {
    return otherwise;
  }
}

const offered = () => new File(Paths.document, 'reminders-offered');
/** Home offers reminders once. Turning them on or saying "not now" both end it. */
export const reminderOffer = {
  answered: () => attempt(() => offered().exists, true),
  answer: () => attempt(() => { if (!offered().exists) offered().create(); }, undefined),
};

const now = () => Date.now();
const uses24h = () => getCalendars()[0]?.uses24hourClock ?? false;

/** The app's one coordinator, shared by the screens and the background task. */
export const reminders = createReminders({
  now,
  cap: ALERT_CAP,
  createPort: createAlertPort,
  checkSounds: checkCustomSounds,
  rearm,
  askPermission,
  language: resolveLanguage,
  uses24h,
  widget: createWidgetPublisher({ now, language: resolveLanguage, uses24h }),
  consent: {
    given: () => asksItself || attempt(() => turnedOn().exists, false),
    give: () => attempt(() => { if (!asksItself && !turnedOn().exists) turnedOn().create(); }, undefined),
  },
  saved: {
    read: () => attempt(() => (lastReport().exists ? (JSON.parse(lastReport().textSync()) as AlertReport | null) : null), null),
    write: (report) => attempt(() => {
      const file = lastReport();
      if (!file.exists) file.create();
      file.writeSync(JSON.stringify(report));
    }, undefined),
  },
});
