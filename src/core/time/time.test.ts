import { formatTime, fromPicker, resolvePicked, timeParts, toPicker, type PickContext } from '.';

const at = (h: number, m = 0) => h * 60 + m;

test.each([
  // at, en 12h, en 24h, ar 12h
  [at(0), '12:00 AM', '00:00', '12:00 ص'],
  [at(5, 7), '5:07 AM', '05:07', '5:07 ص'],
  [at(12), '12:00 PM', '12:00', '12:00 م'],
  [at(12, 45), '12:45 PM', '12:45', '12:45 م'],
  [at(23, 59), '11:59 PM', '23:59', '11:59 م'],
  [at(24), '12:00 AM (next day)', '00:00 (next day)', '12:00 ص (اليوم التالي)'],
  [at(24, 20), '12:20 AM (next day)', '00:20 (next day)', '12:20 ص (اليوم التالي)'],
  [-10, '11:50 PM (previous day)', '23:50 (previous day)', '11:50 م (اليوم السابق)'],
])('%i minutes', (m, en12, en24, ar12) => {
  expect(formatTime(m, { lang: 'en', clock: '12h' })).toBe(en12);
  expect(formatTime(m, { lang: 'en', clock: '24h' })).toBe(en24);
  expect(formatTime(m, { lang: 'ar', clock: '12h' })).toBe(ar12);
});

test('Arabic digits only when asked', () => {
  expect(formatTime(at(17, 30), { lang: 'ar', clock: '12h', digits: 'arabic' })).toBe('٥:٣٠ م');
  expect(timeParts(at(24, 5), { lang: 'ar', clock: '24h', digits: 'arabic' })).toEqual({ time: '٠٠:٠٥', period: null, dayOffset: 1 });
});

test.each([NaN, 0.5, 2880])('refuses to format %p', (m) => {
  expect(() => formatTime(m, { lang: 'en', clock: '12h' })).toThrow(RangeError);
});

describe('picker', () => {
  test('every minute survives both pickers', () => {
    for (let m = 0; m < 1440; m++) {
      expect(fromPicker(toPicker(m, '12h'))).toBe(m);
      expect(fromPicker(toPicker(m, '24h'))).toBe(m);
      expect(toPicker(m + 1440, '12h')).toEqual(toPicker(m, '12h'));
    }
  });
  test('12 AM is midnight and 12 PM is noon', () => {
    expect(fromPicker({ hour: 12, minute: 5, period: 'am' })).toBe(5);
    expect(fromPicker({ hour: 12, minute: 5, period: 'pm' })).toBe(at(12, 5));
  });
  test.each([
    { hour: 0, minute: 0, period: 'am' as const }, { hour: 13, minute: 0, period: 'pm' as const },
    { hour: 5, minute: 0, period: 'evening' as never }, { hour: 5, minute: 0, period: undefined as never },
    { hour: 24, minute: 0, period: null }, { hour: 5, minute: 60, period: null }, { hour: 5.5, minute: 0, period: null },
  ])('rejects %p', (p) => expect(() => fromPicker(p)).toThrow(RangeError));
});

describe('resolvePicked', () => {
  // London in June: Fajr 02:50, Maghrib 21:21.
  const june: PickContext['adhan'] = { fajr: at(2, 50), sunrise: at(4, 43), dhuhr: at(13, 2), asr: at(17, 25), maghrib: at(21, 21) };
  const ok = (m: number) => ({ kind: 'resolved', at: m });

  test.each([
    ['Isha before midnight', 'isha', at(23, 5), june, ok(at(23, 5))],
    ['Isha after midnight', 'isha', at(0, 20), june, ok(at(24, 20))],
    ['Isha at midnight', 'isha', at(0), june, ok(at(24))],
    ['Iqama after midnight, Adhan before', 'ishaIqama', at(0, 10), { ...june, isha: at(23, 50) }, ok(at(24, 10))],
    ['Iqama and Adhan both after midnight', 'ishaIqama', at(0, 35), { ...june, isha: at(24, 20) }, ok(at(24, 35))],
    ['Iqama at the same minute as Adhan', 'ishaIqama', at(0, 20), { ...june, isha: at(24, 20) }, ok(at(24, 20))],
    ['Iqama known only by its Adhan', 'ishaIqama', at(0, 10), { isha: at(23, 50) }, ok(at(24, 10))],
    ['evening Isha with nothing else entered', 'isha', at(20, 15), {}, ok(at(20, 15))],
    ['Taraweeh after midnight', 'taraweeh', at(0, 30), { ...june, isha: at(23, 50) }, ok(at(24, 30))],
    ['Reykjavik Maghrib after midnight', 'maghrib', at(0, 4), { fajr: at(1, 40), sunrise: at(2, 55), dhuhr: at(13, 30), asr: at(18, 20) }, ok(at(24, 4))],
    ['Isha after a Maghrib past midnight', 'isha', at(0, 40), { fajr: at(1, 40), maghrib: at(24, 4) }, ok(at(24, 40))],
    ['Fajr is never next day', 'fajr', at(0, 40), june, ok(at(0, 40))],
    ['Dhuhr Iqama is never next day', 'dhuhrIqama', at(1), june, ok(at(1))],
  ] as const)('%s', (_n, field, clock, adhan, out) => expect(resolvePicked(field, clock, { adhan })).toEqual(out));

  test('asks when the times that would settle it are missing', () => {
    expect(resolvePicked('isha', at(0, 20), { adhan: {} })).toEqual({ kind: 'ambiguous', options: [20, 1460], needs: 'fajr' });
    expect(resolvePicked('isha', at(0, 20), { adhan: { maghrib: at(21, 21) } })).toMatchObject({ kind: 'ambiguous', needs: 'fajr' });
    expect(resolvePicked('isha', at(0, 20), { adhan: {}, nextFajr: at(26, 50) })).toMatchObject({ kind: 'ambiguous', needs: 'maghrib' });
    // Iqama 3 hours after Adhan could be a slip, and there is no Fajr to rule it out.
    expect(resolvePicked('ishaIqama', at(2, 50), { adhan: { isha: at(23, 50) } })).toMatchObject({ kind: 'ambiguous', needs: 'fajr' });
  });

  test('an AM/PM slip is a conflict, not a next-day time', () => {
    const winter = { fajr: at(5, 19), maghrib: at(18, 10) };
    expect(resolvePicked('isha', at(7, 25), { adhan: winter })).toEqual({ kind: 'conflict', at: at(7, 25) });
    expect(resolvePicked('isha', at(17), { adhan: winter })).toEqual({ kind: 'conflict', at: at(17) });
    expect(resolvePicked('ishaIqama', at(19), { adhan: { ...winter, isha: at(19, 25) } })).toEqual({ kind: 'conflict', at: at(19) });
  });

  test('uses the real next Fajr when it is known', () => {
    const adhan = { fajr: at(2, 50), maghrib: at(21, 21) };
    expect(resolvePicked('isha', at(2, 51), { adhan, nextFajr: at(26, 52) })).toMatchObject({ kind: 'resolved', at: at(26, 51) });
    // Only this day's Fajr is known. Tomorrow's may be a minute later, so it cannot rule 2:51 out.
    expect(resolvePicked('isha', at(2, 51), { adhan })).toEqual(ok(at(26, 51)));
  });

  test('a next-day Isha may fall exactly on the next Fajr (Oslo, middle of the night)', () => {
    const adhan = { fajr: 79, sunrise: at(3, 54), dhuhr: at(13, 19), asr: at(18), maghrib: at(22, 44) };
    expect(resolvePicked('isha', 79, { adhan, nextFajr: 1519 })).toEqual(ok(1519));
    expect(resolvePicked('isha', 80, { adhan, nextFajr: 1519 })).toEqual({ kind: 'conflict', at: 80 });
  });

  test('a clock change in the night does not turn a real Isha into a conflict (Tromso, 2026-03-29)', () => {
    expect(resolvePicked('isha', 48, { adhan: { fajr: -8, maghrib: at(19, 40) } })).toEqual(ok(1488));
  });

  test('an AM slip hours after Maghrib is a question, and offers the evening time', () => {
    const london = { fajr: at(6, 15), sunrise: at(8, 5), dhuhr: at(12, 5), asr: at(13, 45), maghrib: at(15, 56) };
    const asked = { kind: 'ambiguous', options: [340, 1780], needs: null, evening: at(17, 40) };
    expect(resolvePicked('isha', at(5, 40), { adhan: london })).toEqual(asked);
    expect(resolvePicked('isha', at(5, 40), { adhan: london, nextFajr: at(30, 15) })).toEqual(asked);
    expect(resolvePicked('ishaIqama', at(6), { adhan: { ...london, isha: at(17, 40) } })).toMatchObject({ kind: 'ambiguous', evening: at(18) });
    expect(resolvePicked('maghrib', at(3, 56), { adhan: { ...london, maghrib: null } })).toMatchObject({ kind: 'ambiguous', evening: at(15, 56) });
    // Maghrib not entered yet: the time that would settle it is named.
    expect(resolvePicked('isha', at(5, 40), { adhan: { fajr: at(6, 15) } })).toMatchObject({ kind: 'ambiguous', needs: 'maghrib' });
    const stockholm = { fajr: at(6, 20), maghrib: at(14, 48) };
    expect(resolvePicked('isha', at(5, 5), { adhan: stockholm })).toMatchObject({ kind: 'ambiguous', evening: at(17, 5) });
  });

  test.each([
    ['Stockholm June Isha', 'isha', at(0, 50), { fajr: at(2, 30), maghrib: at(22, 8) }, at(24, 50)],
    ['Stockholm June Iqama', 'ishaIqama', at(1), { fajr: at(2, 30), maghrib: at(22, 8), isha: at(23, 59) }, at(25)],
    ['Kerala Ramadan night prayer', 'taraweeh', at(0, 30), { fajr: at(5, 25), maghrib: at(18, 38), isha: at(19, 48) }, at(24, 30)],
  ] as const)('%s after midnight is still taken without asking', (_n, field, clock, adhan, out) =>
    expect(resolvePicked(field, clock, { adhan })).toEqual(ok(out)));
});
