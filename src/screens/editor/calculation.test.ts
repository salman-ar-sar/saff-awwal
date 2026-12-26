import { calculate, settingsFor } from '@/core/calc';
import type { CalcSettings, ConfirmedDay, DayTimes, ServiceDate } from '@/core/types';
import { validator } from '@/core/validate';

import { calculatedDraft, calculatedForChecks } from './calculation';

const london = { latitude: 51.5, longitude: -0.12, timezone: 'Europe/London' };
const kolkata = { latitude: 22.57, longitude: 88.36, timezone: 'Asia/Kolkata' };
const start = { method: 'muslim_world_league', asr: 'standard' } as const;

test('a Fajr and Isha the sun gives no answer for are left empty, with the reason', () => {
  const { draft, sunTooHigh } = calculatedDraft(london, '2026-06-21', start);
  expect(sunTooHigh).toEqual(['fajr', 'isha']);
  expect(Object.keys(draft.times)).toEqual(['sunrise', 'dhuhr', 'asr', 'maghrib']);
  expect(draft.estimatedAdhans).toEqual(['sunrise', 'dhuhr', 'asr', 'maghrib']);
  const winter = calculatedDraft(london, '2026-12-25', start);
  expect(winter.sunTooHigh).toEqual([]);
  expect(winter.draft.estimatedAdhans).toHaveLength(6);
});

test('no location means no calculated times, and no other reason is claimed', () => {
  for (const place of [{ ...london, latitude: null }, { ...london, longitude: null }, { ...london, latitude: null, longitude: null }]) {
    expect(calculatedDraft(place, '2026-12-25', start)).toEqual({ draft: { date: '2026-12-25', times: {}, estimatedAdhans: [] }, sunTooHigh: [] });
    expect(calculatedForChecks(place, '2026-12-25', null, {})).toEqual({ draftDate: { adhan: {} }, nearestDate: null });
  }
});

describe('the jump check picks the Asr rule the masjid follows', () => {
  const board = (place: typeof london, date: ServiceDate, asr: CalcSettings['asr']): ConfirmedDay => {
    const settings = settingsFor('muslim_world_league', { asr, highLatitude: 'middle_of_night', polar: 'unresolved' });
    const { wall } = calculate({ date, lat: place.latitude, lon: place.longitude, tz: place.timezone, settings });
    return { date, adhan: wall as DayTimes['adhan'], iqama: {}, source: 'manual', estimatedAdhans: [] };
  };
  const jumps = (place: typeof london, near: ConfirmedDay, draft: ConfirmedDay, choices = {}) =>
    validator.check({
      date: draft.date, tz: place.timezone, draft, nearest: near, nextFajr: null,
      calculated: calculatedForChecks(place, draft.date, near, choices),
    }).filter((i) => i.code === 'jump_over_15' && i.field === 'asr');

  test.each([['Kolkata', kolkata, '2026-06-21', '2026-12-21'], ['London', london, '2026-03-01', '2026-06-01']])(
    '%s: neither rule raises a false warning', (_n, place, a, b) => {
      for (const asr of ['standard', 'hanafi'] as const) expect(jumps(place, board(place, a, asr), board(place, b, asr))).toEqual([]);
    });
  test('a day typed by the other rule does warn', () =>
    expect(jumps(kolkata, board(kolkata, '2026-12-10', 'hanafi'), board(kolkata, '2026-12-21', 'standard'))).toHaveLength(1));
  test('a rule the user chose is kept', () => {
    const near = board(kolkata, '2026-06-21', 'hanafi');
    expect(calculatedForChecks(kolkata, '2026-12-21', near, { asr: 'standard' }).nearestDate?.adhan?.asr)
      .toBe(board(kolkata, '2026-06-21', 'standard').adhan.asr);
  });
});
