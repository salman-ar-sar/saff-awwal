import type { ConfirmedDay, DayTimes, PartialTimes, ValidationInput } from '../types';
import { calculate, settingsFor } from '../calc';
import { dayLater, gapMinutes, validator } from '.';

const at = (h: number, m = 0) => h * 60 + m;
const IST = 'Asia/Kolkata';

// Real boards read from photos in spikes/ocr/ground-truth*.json.
const insatDec10: DayTimes = {
  adhan: { fajr: at(5, 14), sunrise: at(6, 38), dhuhr: at(12, 23), asr: at(15, 39), maghrib: at(18, 6), isha: at(19, 20) },
  iqama: { fajr: at(5, 39), dhuhr: at(12, 43), asr: at(15, 59), maghrib: at(18, 11), isha: at(19, 40) }, khutbah: at(13, 5),
};
const insatDec22: DayTimes = {
  adhan: { fajr: at(5, 20), sunrise: at(6, 44), dhuhr: at(12, 29), asr: at(15, 45), maghrib: at(18, 12), isha: at(19, 26) },
  iqama: { fajr: at(5, 45), dhuhr: at(12, 49), asr: at(16, 5), maghrib: at(18, 17), isha: at(19, 46) }, khutbah: at(13, 5),
};
const btlrNov2: DayTimes = {
  adhan: { fajr: at(5, 4), sunrise: at(6, 15), dhuhr: at(12, 9), asr: at(15, 30), maghrib: at(18, 2), isha: at(19, 14) },
  iqama: { fajr: at(5, 29), dhuhr: at(12, 45), asr: at(16), maghrib: at(18, 6), isha: at(19, 29) }, khutbah: at(13, 7),
};
const ecbJun21: DayTimes = {
  adhan: { fajr: at(4, 41), sunrise: at(6, 4), dhuhr: at(12, 29), asr: at(15, 56), maghrib: at(18, 51), isha: at(20, 8) },
  iqama: { fajr: at(5, 11), dhuhr: at(12, 44), asr: at(16, 11), maghrib: at(18, 56), isha: at(20, 23) }, khutbah: at(13),
};

function check(draft: PartialTimes, more: Partial<ValidationInput> = {}) {
  return validator.check({ date: '2026-12-22', tz: IST, draft, nearest: null, calculated: { draftDate: {}, nearestDate: null }, nextFajr: null, ...more });
}
const brief = (issues: ReturnType<typeof check>) => issues.map((i) => `${i.severity} ${i.code} ${i.field}`);
const edit = (day: DayTimes, adhan: PartialTimes['adhan'] = {}, iqama: PartialTimes['iqama'] = {}, rest: PartialTimes = {}): PartialTimes =>
  ({ ...day, ...rest, adhan: { ...day.adhan, ...adhan }, iqama: { ...day.iqama, ...iqama } });
const confirmed = (date: string, t: DayTimes): ConfirmedDay => ({ ...t, date, source: 'manual', estimatedAdhans: [] });

test.each([['Insat 10 Dec', insatDec10], ['Insat 22 Dec', insatDec22], ['BTLR', btlrNov2], ['ECB-2', ecbJun21]])(
  'the real %s board has no issues', (_n, day) => expect(check(day, { nextFajr: day.adhan.fajr + 1440 })).toEqual([]));

describe('blocks', () => {
  test('an empty day is missing all six', () => {
    expect(brief(check({}))).toEqual(['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'].map((e) => `block missing_adhan ${e}`));
  });
  test.each<[string, PartialTimes, string[]]>([
    ['missing Fajr (null)', edit(insatDec22, { fajr: null }), ['block missing_adhan fajr']],
    ['missing Asr (NaN)', edit(insatDec22, { asr: NaN }), ['block missing_adhan asr']],
    ['Asr equal to Dhuhr', edit(insatDec22, { asr: at(12, 29) }, { asr: null }), ['block out_of_order asr', 'warn iqama_after_next_adhan dhuhrIqama']],
    ['Isha typed as AM', edit(insatDec22, { isha: at(7, 26) }, { isha: null }), ['block out_of_order isha', 'warn iqama_after_next_adhan maghribIqama']],
    ['order still checked across a hole', edit(insatDec22, { sunrise: null, dhuhr: at(5) }, { fajr: null }), ['block missing_adhan sunrise', 'block out_of_order dhuhr', 'warn gap_over_90 dhuhrIqama']],
    ['Iqama before Adhan', edit(insatDec22, {}, { asr: at(15, 44) }), ['block iqama_before_adhan asrIqama']],
    ['Iqama with Adhan is fine', edit(insatDec22, {}, { maghrib: at(18, 12) }), []],
    ['Salah before Khutbah', edit(insatDec22, {}, {}, { jumuahSalah: at(13, 4) }), ['block salah_before_khutbah jumuahSalah']],
    ['Salah with Khutbah is fine', edit(insatDec22, {}, {}, { jumuahSalah: at(13, 5) }), []],
    ['Salah alone is fine', edit(insatDec22, {}, {}, { khutbah: null, jumuahSalah: at(13, 30) }), []],
    ['no Jumuah and no Iqama is fine', { adhan: insatDec22.adhan }, []],
  ])('%s', (_n, draft, out) => expect(brief(check(draft))).toEqual(out));

  test('says which prayer it should follow', () => {
    expect(check(edit(insatDec22, { isha: at(18) }, { isha: null }))[0]).toEqual({ code: 'out_of_order', severity: 'block', field: 'isha', params: { after: 'maghrib' } });
  });
});

describe('warnings', () => {
  test('gap: 90 is fine, 91 warns', () => {
    expect(check(edit(insatDec22, {}, { dhuhr: at(13, 59) }))).toEqual([]);
    expect(check(edit(insatDec22, {}, { dhuhr: at(14) }))).toEqual([{ code: 'gap_over_90', severity: 'warn', field: 'dhuhrIqama', params: { minutes: 91 } }]);
  });
  test.each<[string, PartialTimes['iqama'], string[]]>([
    ['Fajr Iqama a minute before sunrise', { fajr: at(6, 43) }, []],
    ['Fajr Iqama at sunrise', { fajr: at(6, 44) }, ['warn iqama_after_next_adhan fajrIqama']],
    ['Asr Iqama at Maghrib', { asr: at(18, 12) }, ['warn gap_over_90 asrIqama', 'warn iqama_after_next_adhan asrIqama']],
    ['Maghrib Iqama after Isha', { maghrib: at(19, 30) }, ['warn iqama_after_next_adhan maghribIqama']],
  ])('%s', (_n, iqama, out) => expect(brief(check(edit(insatDec22, {}, iqama)))).toEqual(out));

  test('Isha Iqama is compared with the next Fajr, across midnight', () => {
    const june = edit(ecbJun21, { maghrib: at(21, 21), isha: at(24, 20) }, { maghrib: null, isha: at(25, 40) });
    expect(check(june, { nextFajr: at(25, 41) })).toEqual([]);
    expect(brief(check(june, { nextFajr: at(25, 40) }))).toEqual(['warn iqama_after_next_adhan ishaIqama']);
    expect(check(june, { nextFajr: null })).toEqual([]);
  });
});

describe('jump from the nearest confirmed date', () => {
  const calc: DayTimes = { adhan: { fajr: at(5, 17), sunrise: at(6, 41), dhuhr: at(12, 26), asr: at(15, 42), maghrib: at(18, 9), isha: at(19, 23) }, iqama: {} };
  const near = { nearest: confirmed('2026-12-10', insatDec10), calculated: { draftDate: calc, nearestDate: insatDec10 } };

  test('15 either way is fine, 16 warns', () => {
    const asr = (m: number) => check(edit(insatDec22, { asr: calc.adhan.asr + m }, { asr: null }), near);
    expect([asr(15), asr(-15)]).toEqual([[], []]);
    const warning = { code: 'jump_over_15', severity: 'warn', field: 'asr', params: { minutes: 16, date: '2026-12-10' } };
    expect([asr(16), asr(-16)]).toEqual([[warning], [warning]]);
  });
  test('the usual difference from calculation is not a jump', () => {
    const late = (d: DayTimes, by: number): DayTimes => ({ ...d, adhan: { ...d.adhan, asr: d.adhan.asr + by }, iqama: {} });
    expect(check(late(calc, 40), { nearest: confirmed('2026-12-10', late(insatDec10, 40)), calculated: near.calculated })).toEqual([]);
  });
  test('no confirmed date or no calculation means no jump warning', () => {
    const odd = edit(insatDec22, { asr: at(16, 30) }, { asr: null });
    expect(check(odd)).toEqual([]);
    expect(check(odd, { ...near, calculated: { draftDate: calc, nearestDate: null } })).toEqual([]);
    expect(check(odd, { ...near, calculated: { draftDate: { adhan: { ...calc.adhan, asr: null } }, nearestDate: insatDec10 } })).toEqual([]);
  });

  const settings = settingsFor('karachi', { asr: 'standard', highLatitude: 'middle_of_night', polar: 'aqrab_balad' });
  test('real board: June to September moves Maghrib 20 minutes with no warning', () => {
    const sep12: DayTimes = {
      adhan: { fajr: at(4, 59), sunrise: at(6, 14), dhuhr: at(12, 24), asr: at(15, 35), maghrib: at(18, 31), isha: at(19, 40) },
      iqama: { fajr: at(5, 29), dhuhr: at(12, 39), asr: at(15, 50), maghrib: at(18, 36), isha: at(19, 55) }, khutbah: at(13),
    };
    // The masjid's location is not known. This is a stand-in for its region, good enough for a 15-minute check.
    const place = { lat: 11.25, lon: 75.8, tz: IST, settings };
    const calculated = {
      draftDate: { adhan: calculate({ ...place, date: '2026-09-12' }).wall }, nearestDate: { adhan: calculate({ ...place, date: '2026-06-21' }).wall },
    };
    const input = { date: '2026-09-12', nearest: confirmed('2026-06-21', ecbJun21), calculated };
    expect(check(sep12, input)).toEqual([]);
    // A misread digit on the same board: Maghrib 6:31 read as 6:51.
    expect(brief(check(edit(sep12, { maghrib: at(18, 51) }, { maghrib: null }), input))).toEqual(['warn jump_over_15 maghrib']);
  });

  test.each([['forward', '2026-03-28', '2026-03-29', 60], ['back', '2026-10-24', '2026-10-25', -60]])(
    'clocks going %s: a board that follows the change is silent, one that does not warns', (_n, before, after, shift) => {
      const place = { lat: 51.5074, lon: -0.1278, tz: 'Europe/London', settings };
      const day = (date: string) => calculate({ ...place, date }).wall;
      const old = day(before) as DayTimes['adhan'];
      const today = day(after) as DayTimes['adhan'];
      expect(Math.abs(today.dhuhr - old.dhuhr - shift)).toBeLessThanOrEqual(1);
      const input = {
        date: after, tz: 'Europe/London', nearest: confirmed(before, { adhan: old, iqama: {} }),
        calculated: { draftDate: { adhan: today }, nearestDate: { adhan: old } },
      };
      expect(check({ adhan: today }, input)).toEqual([]);
      expect(brief(check({ adhan: old }, input)).filter((x) => x.includes('jump'))).toHaveLength(6);
    });
});

describe('Isha long after Maghrib', () => {
  const dec: DayTimes = { adhan: { fajr: at(6, 15), sunrise: at(8, 5), dhuhr: at(12, 5), asr: at(13, 45), maghrib: at(15, 56), isha: at(17, 40) }, iqama: {} };
  const london = { date: '2026-12-25', tz: 'Europe/London' };
  test('5:40 AM meant as PM warns, whoever entered it', () => {
    expect(check(dec, london)).toEqual([]);
    expect(check(edit(dec, { isha: 1780 }), london)).toEqual([
      { code: 'gap_over_90', severity: 'warn', field: 'isha', params: { minutes: 824, from: 'maghrib' } },
    ]);
    expect(brief(check(edit(dec, { maghrib: at(27, 56), isha: at(29, 40) }), london))).toEqual(['warn gap_over_90 maghrib']);
  });
  test.each<[string, string, string, DayTimes['adhan']]>([
    ['Stockholm in June', '2026-06-21', 'Europe/Stockholm', { fajr: at(2, 30), sunrise: at(3, 31), dhuhr: at(12, 50), asr: at(17, 25), maghrib: at(22, 8), isha: at(24, 50) }],
    ['Reykjavik in June', '2026-06-21', 'Atlantic/Reykjavik', { fajr: at(1, 40), sunrise: at(2, 55), dhuhr: at(13, 30), asr: at(18, 20), maghrib: at(24, 4), isha: at(24, 40) }],
  ])('%s, really after midnight, is silent', (_n, date, tz, adhan) => expect(check({ adhan }, { date, tz })).toEqual([]));
});

test.each([Infinity, -Infinity, 12.5, -1, 2160, 1e12])('%p counts as missing and never throws', (bad) => {
  expect(brief(check(edit(insatDec22, { fajr: bad })))).toEqual(['block missing_adhan fajr']);
  expect(check(edit(insatDec22, {}, { isha: bad }, { khutbah: bad }), { nextFajr: bad === 2160 ? NaN : bad })).toEqual([]);
});

describe('Khutbah', () => {
  const warn = (minutes: number) => ({ code: 'jump_over_15', severity: 'warn', field: 'khutbah', params: { minutes, date: '2026-12-10' } });
  const from = (khutbah: number, more: Partial<ValidationInput> = {}) =>
    check(edit(insatDec22, {}, {}, { khutbah }), { nearest: confirmed('2026-12-10', insatDec10), ...more });
  test('before the Dhuhr Adhan warns', () => {
    const issue = { code: 'out_of_order', severity: 'warn', field: 'khutbah', params: { before: 'dhuhr' } };
    expect(check(edit(insatDec22, {}, {}, { khutbah: at(1, 15) }))).toEqual([issue]);
    expect(check(edit(insatDec22, {}, {}, { khutbah: at(12, 29) }))).toEqual([]);
    expect(check(edit(insatDec22, {}, {}, { khutbah: null, jumuahSalah: at(1, 30) }))).toEqual([{ ...issue, field: 'jumuahSalah' }]);
  });
  test('15 minutes from the nearest date is fine, 16 warns, with no calculation needed', () => {
    expect([from(at(13, 20)), from(at(12, 50))]).toEqual([[], []]);
    expect([from(at(13, 21)), from(at(12, 49))]).toEqual([[warn(16)], [warn(16)]]);
  });
  test('clocks changing in between is not a jump, whether or not the masjid moves with them', () => {
    const near = confirmed('2026-10-23', { ...insatDec10, khutbah: at(13, 30) });
    const after = (khutbah: number) => brief(from(khutbah, { date: '2026-10-30', tz: 'Europe/London', nearest: near })).filter((i) => i.includes('khutbah'));
    expect([after(at(13, 30)), after(at(12, 30)), after(at(14, 30))]).toEqual([[], [], ['warn jump_over_15 khutbah']]);
  });
});

describe('Adhan to Iqama gap against the nearest date', () => {
  const near = { nearest: confirmed('2026-12-10', insatDec10) }; // Isha gap 20
  test('a change of 15 is fine, 16 warns', () => {
    const isha = (gap: number, more = near) => check(edit(insatDec22, {}, { isha: insatDec22.adhan.isha + gap }), more);
    expect([isha(35), isha(5)]).toEqual([[], []]);
    expect(isha(36)).toEqual([{ code: 'jump_over_15', severity: 'warn', field: 'ishaIqama', params: { minutes: 16, date: '2026-12-10', of: 'gap' } }]);
    // An estimated Adhan gives no gap to compare with.
    expect(isha(36, { nearest: { ...confirmed('2026-12-10', insatDec10), estimatedAdhans: ['isha'] } })).toEqual([]);
  });
});

test('a time the app estimated on the nearest date is not compared', () => {
  const nearest = confirmed('2026-12-10', edit(insatDec10, { fajr: at(4, 30) }, { fajr: null }) as DayTimes);
  const input = { nearest, calculated: { draftDate: insatDec22, nearestDate: insatDec10 } };
  const draft = edit(insatDec22, {}, { fajr: null });
  expect(brief(check(draft, input))).toEqual(['warn jump_over_15 fajr']);
  expect(check(draft, { ...input, nearest: { ...nearest, estimatedAdhans: ['fajr'] } })).toEqual([]);
});

describe('New York, 2026-03-08: 2:00 to 3:00 AM does not exist', () => {
  const day = (fajr: number, iqama: number | null, sunrise = at(7, 19)): PartialTimes =>
    ({ adhan: { fajr, sunrise, dhuhr: at(13, 7), asr: at(16, 23), maghrib: at(18, 55), isha: at(20, 20) }, iqama: { fajr: iqama } });
  const ny = { date: '2026-03-08', tz: 'America/New_York' };
  test('an Iqama that reads earlier than its Adhan blocks, as the database would', () => {
    expect(check(day(at(3, 10), at(2, 50)), ny)).toEqual([
      { code: 'iqama_before_adhan', severity: 'block', field: 'fajrIqama', params: { minutes: 20 } },
    ]);
  });
  test('so do Adhans and Jumuah out of order on the clock', () => {
    expect(brief(check(day(at(3, 10), null, at(2, 50)), ny))).toContain('block out_of_order sunrise');
    expect(brief(check({ ...day(at(5), null), khutbah: at(3, 10), jumuahSalah: at(2, 50) }, ny))).toContain('block salah_before_khutbah jumuahSalah');
  });
});

test('dayLater follows the clock change that night', () => {
  expect(dayLater('2026-12-25', 'Europe/London', at(6, 15))).toBe(at(30, 15));
  expect(dayLater('2026-03-28', 'Europe/London', at(4, 30))).toBe(at(29, 30));
});

describe('gapMinutes', () => {
  test.each([
    ['ordinary', '2026-12-22', IST, at(12, 29), at(12, 49), 20],
    ['across midnight', '2026-12-22', IST, at(23, 50), at(24, 10), 20],
    ['earlier is negative', '2026-12-22', IST, at(13), at(12, 50), -10],
    ['clocks go forward in between', '2026-03-29', 'Europe/London', at(0, 50), at(2, 10), 20],
    ['clocks go back in between', '2026-10-25', 'Europe/London', at(0, 50), at(2, 10), 140],
    ['forward after midnight, on the evening before', '2026-04-23', 'Africa/Cairo', at(23, 50), at(25, 10), 20],
  ])('%s', (_n, date, tz, a, b, out) => expect(gapMinutes(date, tz, a, b)).toBe(out));
});
