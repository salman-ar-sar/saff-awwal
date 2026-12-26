import { existsSync } from 'node:fs';
import { join } from 'node:path';

import { planner } from '@/core/alerts';
import { day, hm, prefs, type DayOver } from '@/core/alerts/testing';
import { formatTime } from '@/core/time';
import { zone } from '@/core/zone';
import { translator } from '@/i18n/translate';

import manifest from '../../assets/sounds/manifest.json';
import { bundledSounds, MAX_SOUND_MS, resolveSound } from './sounds';
import { toNative, wording } from './wording';

const thursday = '2026-12-24';
function say(kind: string, over: DayOver & { date?: string; lead?: number; lang?: 'en' | 'ar' } = {}) {
  const { date = thursday, lead = 10, lang = 'en' } = over;
  const [alert] = planner.plan('m1', [day(date, over)], prefs({ leadMin: lead }, [kind]), zone.toInstant(date, 0, 'Europe/London'), 64).alerts;
  return Object.values(wording(alert!, translator(lang), (at) => formatTime(at, { lang, clock: '12h' })));
}

test.each<[string, Parameters<typeof say>[1], string, string]>([
  ['dhuhr.adhan', {}, 'Dhuhr', 'Dhuhr Adhan, 12:29 PM'],
  ['dhuhr.iqama', {}, 'Dhuhr Iqama', '10 min to Dhuhr Iqama at 12:45 PM'],
  ['dhuhr.iqama', { lead: 0 }, 'Dhuhr Iqama', 'Dhuhr Iqama now, 12:45 PM'],
  ['dhuhr.iqama', { estimated: true }, 'Dhuhr Iqama', '10 min to Dhuhr Iqama at 12:45 PM (estimated)'],
  ['dhuhr.iqama', { date: '2026-12-25' }, 'Jumu’ah Khutbah', '10 min to Jumu’ah Khutbah at 1:00 PM'],
  ['maghrib.iqama', { lead: 30 }, 'Maghrib Iqama', '15 min to Maghrib Iqama at 6:15 PM'],
  ['isha.iqama', { adhan: { isha: hm(24, 20) }, iqama: { isha: hm(24, 40) } }, 'Isha Iqama', '10 min to Isha Iqama at 12:40 AM'], // not "next day"
  ['suhoor', { ramadan: true }, 'Suhoor', 'Suhoor ends in 10 min, at 5:00 AM'],
  ['suhoor', { ramadan: true, lead: 0 }, 'Suhoor', 'Suhoor ends now, 5:00 AM'],
  ['iftar', { ramadan: true }, 'Iftar', 'Time to break your fast, 6:00 PM'],
  ['taraweeh', { ramadan: true }, 'Taraweeh', '10 min to Taraweeh at 9:00 PM'],
  ['dhuhr.adhan', { lang: 'ar' }, 'الظهر', 'أذان الظهر، 12:29 م'],
  ['dhuhr.iqama', { lang: 'ar', estimated: true }, 'إقامة الظهر', 'بقيت 10 دقائق على إقامة الظهر، 12:45 م (تقديري)'],
  ['maghrib.iqama', { lang: 'ar', lead: 2 }, 'إقامة المغرب', 'بقيت دقيقتان على إقامة المغرب، 6:15 م'],
])('%s %j', (kind, over, title, body) => {
  expect(say(kind, over)).toEqual([title, body]);
});

test('the hash changes with anything the user would notice, and with nothing else', () => {
  const [alert] = planner.plan('m1', [day(thursday)], prefs(), zone.toInstant(thursday, 0, 'Europe/London'), 64).alerts;
  const words = { title: 'a', body: 'b' };
  const hash = (a = alert!, w = words, sound = 'beep') => toNative(a, w, sound).hash;
  const others = [hash({ ...alert!, fireAt: 1 }), hash({ ...alert!, vibrate: false }), hash(alert, { ...words, body: 'c' }), hash(alert, words, 'silent')];
  expect(new Set([hash(), ...others]).size).toBe(5);
  expect(hash({ ...alert! })).toBe(hash());
});

describe('sounds', () => {
  const good = { file: 'a.wav', title: 'A', source: 'https://example.org', licence: 'CC0', durationMs: 20_000, approved: true };

  test('a sound that cannot play becomes the beep, with a reason', () => {
    expect(resolveSound('silent', [])).toMatchObject({ key: 'silent', file: null, issue: null });
    expect(resolveSound('beep', [])).toMatchObject({ key: 'beep', file: 'beep.wav', issue: null });
    expect(resolveSound('adhan', [])).toMatchObject({ key: 'beep', file: 'beep.wav', issue: 'adhan_missing' });
    expect(resolveSound('custom:x', [])).toMatchObject({ key: 'beep', issue: 'custom_missing' });
    expect(resolveSound('drum', [])).toMatchObject({ key: 'beep', issue: 'unknown_sound' });
    const having = (adhan: typeof good) => resolveSound('adhan', [], { ...bundledSounds, adhan });
    expect(having(good)).toMatchObject({ key: 'adhan', file: 'a.wav', issue: null });
    expect(having({ ...good, approved: false }).issue).toBe('adhan_unapproved');
    expect(having({ ...good, licence: '' }).issue).toBe('adhan_unapproved');
    expect(having({ ...good, durationMs: MAX_SOUND_MS + 1 }).issue).toBe('too_long');
  });

  test('every approved sound has its file, licence and source, and a name Android accepts', () => {
    for (const sound of Object.values(manifest.sounds)) {
      if (!sound.approved) continue;
      expect(existsSync(join(__dirname, '../../assets/sounds', sound.file!))).toBe(true);
      expect(sound.file).toMatch(/^[a-z][a-z0-9_]*\.wav$/);
      expect(sound.licence && sound.source).toBeTruthy();
      expect(sound.durationMs).toBeLessThanOrEqual(MAX_SOUND_MS);
    }
  });
});
