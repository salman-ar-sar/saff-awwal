import type { NativeAlert, PlannedAlert, Prayer, WallMinutes } from '@/core/types';
import type { Translate } from '@/i18n/translate';

export interface Words { title: string; body: string }

/** `formatTime` gets clock minutes of its own day, 0 to 1439: by the time it is read, "next day" would be wrong. */
export function wording(alert: PlannedAlert, t: Translate, formatTime: (at: WallMinutes) => string): Words {
  const { event, kind, leadMin: count } = alert;
  if (kind === 'openApp' || !event) return { title: t('alert.openApp.title'), body: t('alert.openApp.body') };
  const time = formatTime(((event.at % 1440) + 1440) % 1440);
  const said = (title: string, text: string): Words => ({ title, body: event.estimated ? t('alert.estimated', { text }) : text });
  const upTo = (name: string) => (count > 0 ? t('alert.lead.body', { count, name, time }) : t('alert.now.body', { name, time }));

  if (kind === 'suhoor') return said(t('alert.suhoor.title'), count > 0 ? t('alert.suhoor.body', { count, time }) : t('alert.suhoor.now', { time }));
  if (kind === 'iftar') return said(t('alert.iftar.title'), t('alert.iftar.body', { time }));
  if (kind === 'taraweeh') return said(t('alert.taraweeh.title'), upTo(t('alert.taraweeh.title')));
  const [prayer, part] = kind.split('.') as [Prayer, 'adhan' | 'iqama'];
  if (part === 'adhan') return said(t(`prayer.${prayer}`), t('alert.adhan.body', { name: t(`field.${prayer}`), time }));
  const name = t(event.field === 'khutbah' ? 'field.khutbah' : `field.${prayer}Iqama`);
  return said(name, upTo(name));
}

/** Raise when put() starts giving the phone something different for the same alert, so that everything is sent again. */
const FORMAT = 1;

/** FNV-1a over UTF-16 units, twice with different seeds. It detects change; it is not for security. */
function digest(text: string): string {
  let a = 0x811c9dc5;
  let b = 0x01000193;
  for (let i = 0; i < text.length; i++) {
    a = Math.imul(a ^ text.charCodeAt(i), 0x01000193);
    b = Math.imul(b ^ text.charCodeAt(i), 0x85ebca6b);
  }
  return (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0');
}

/** `soundKey` is the sound that will really play, after any fallback, so approving an Adhan later changes the hash. */
export function toNative(alert: PlannedAlert, words: Words, soundKey: string): NativeAlert {
  const { id, fireAt, vibrate } = alert;
  const hash = digest(JSON.stringify([FORMAT, id, fireAt, words.title, words.body, soundKey, vibrate]));
  return { id, fireAt, ...words, soundKey, vibrate, hash };
}
