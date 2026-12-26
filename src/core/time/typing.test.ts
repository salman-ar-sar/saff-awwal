import { boardParts, likelyPeriod, readTyped, typedText } from '.';

test.each([
  ['', '–:––'], ['6', '–:–6'], ['61', '–:61'], ['616', '6:16'], ['1249', '12:49'], ['0530', '05:30'],
])('"%s" is shown as %s', (digits, text) => expect(typedText(digits)).toBe(text));

test.each([
  ['', '12h', { kind: 'empty' }],
  ['6', '12h', { kind: 'partial' }],
  ['61', '12h', { kind: 'partial' }],
  ['616', '12h', { kind: 'time', hour: 6, minute: 16 }],
  ['1249', '12h', { kind: 'time', hour: 12, minute: 49 }],
  ['0616', '12h', { kind: 'time', hour: 6, minute: 16 }],
  ['061', '12h', { kind: 'partial' }], // on the way to 06:16
  ['160', '12h', { kind: 'impossible' }],
  ['665', '12h', { kind: 'impossible' }],
  ['77', '12h', { kind: 'impossible' }],
  ['1545', '12h', { kind: 'impossible' }],
  ['0030', '12h', { kind: 'impossible' }],
  ['1545', '24h', { kind: 'time', hour: 15, minute: 45 }],
  ['0030', '24h', { kind: 'time', hour: 0, minute: 30 }],
  ['160', '24h', { kind: 'partial' }],
  ['2460', '24h', { kind: 'impossible' }],
  ['2400', '24h', { kind: 'impossible' }],
] as const)('"%s" on a %s clock', (digits, clock, read) => expect(readTyped(digits, clock)).toEqual(read));

test('every minute of the day can be typed, and reads back as itself', () => {
  for (let h = 0; h < 24; h++) for (let m = 0; m < 60; m++) {
    const digits = `${h}${String(m).padStart(2, '0')}`;
    expect(readTyped(digits, '24h')).toEqual({ kind: 'time', hour: h, minute: m });
    if (h >= 1 && h <= 12) expect(readTyped(digits, '12h')).toEqual({ kind: 'time', hour: h, minute: m });
  }
});

test.each([
  ['fajr', null, 'am'], ['fajrIqama', 12, 'am'], ['sunrise', 6, 'am'],
  ['dhuhr', null, 'pm'], ['dhuhr', 12, 'pm'], ['dhuhr', 11, 'am'], ['dhuhrIqama', 10, 'am'], ['khutbah', 11, 'am'], ['jumuahSalah', 1, 'pm'],
  ['asr', 11, 'pm'], ['asrIqama', 4, 'pm'],
  ['maghrib', 6, 'pm'], ['maghrib', 12, 'am'], ['maghrib', 3, 'pm'], ['maghribIqama', 2, 'pm'], ['isha', null, 'pm'], ['isha', 9, 'pm'], ['ishaIqama', 1, 'am'], ['isha', 3, 'am'], ['isha', 4, 'pm'],
] as const)('%s at %s starts on %s', (field, hour, period) => expect(likelyPeriod(field, hour)).toBe(period));

test('a board writes AM and PM only where they are unusual', () => {
  const period = (field: 'fajr' | 'dhuhr' | 'isha', at: number, clock: '12h' | '24h' = '12h') => boardParts(field, at, { lang: 'en', clock }).period;
  expect(period('fajr', 330)).toBeNull();
  expect(period('dhuhr', 750)).toBeNull();
  expect(period('dhuhr', 715)).toBe('AM');
  expect(period('isha', 1200)).toBeNull();
  expect(period('isha', 1460)).toBe('AM');
  expect(period('isha', 1460, '24h')).toBeNull();
});
