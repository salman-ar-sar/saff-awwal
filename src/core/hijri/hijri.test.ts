import { zone } from '../zone';
import { FIRST_HIJRI_YEAR, LAST_HIJRI_YEAR, hijriAt, hijriMonth, toHijri } from '.';

describe('against the platform calendar (ICU)', () => {
  // eslint-disable-next-line no-restricted-globals -- the independent source; the app itself never uses it
  const intl = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', { timeZone: 'UTC', year: 'numeric', month: 'numeric', day: 'numeric' });
  const platform = (date: string) => {
    const part = Object.fromEntries(intl.formatToParts(new Date(date)).map((p) => [p.type, p.value]));
    return { year: Number(part.year), month: Number(part.month), day: Number(part.day) };
  };
  const every = (from: number, to: number) => Array.from({ length: (to - from + 1) * 12 }, (_, i) => [from + Math.floor(i / 12), (i % 12) + 1] as const);

  test('1420 to 1450: identical on every day', () => {
    expect(intl.resolvedOptions().calendar).toBe('islamic-umalqura');
    for (const [year, month] of every(FIRST_HIJRI_YEAR, 1450)) {
      hijriMonth(year, month)!.forEach((date, i) => {
        expect(toHijri(date)).toEqual({ year, month, day: i + 1 });
        expect(platform(date)).toEqual({ year, month, day: i + 1 });
      });
    }
  });

  test('1451 to 1500: ICU may start a month a day away, never more', () => {
    for (const [year, month] of every(1451, LAST_HIJRI_YEAR)) {
      const start = hijriMonth(year, month)![0]!;
      const near = [-1, 0, 1].map((n) => platform(zone.addDays(start, n)));
      expect(near).toContainEqual({ year, month, day: 1 });
    }
  });
});

/** .NET's UmAlQuraCalendar.cs (github.com/dotnet/runtime): each year's first day, 1420 to 1500, in days after 1999-04-17. */
const DOTNET_YEAR_STARTS = [
  0, 355, 709, 1063, 1417, 1771, 2126, 2481, 2835, 3190, 3544, 3898, 4252, 4606, 4961, 5315, 5670, 6024,
  6378, 6732, 7087, 7441, 7796, 8150, 8505, 8859, 9213, 9567, 9922, 10277, 10631, 10985, 11339, 11694, 12048, 12403,
  12757, 13112, 13466, 13820, 14174, 14529, 14883, 15238, 15592, 15947, 16301, 16655, 17009, 17364, 17718, 18073, 18427, 18781,
  19135, 19490, 19844, 20199, 20553, 20908, 21262, 21616, 21970, 22325, 22679, 23034, 23389, 23743, 24097, 24451, 24805, 25160,
  25515, 25869, 26223, 26577, 26931, 27286, 27640, 27995, 28349,
];
test('every year starts on the day .NET has, and the table is unbroken', () => {
  DOTNET_YEAR_STARTS.forEach((n, i) => expect(hijriMonth(1420 + i, 1)![0]).toBe(zone.addDays('1999-04-17', n)));
  const all = Array.from({ length: 81 * 12 }, (_, i) => hijriMonth(1420 + Math.floor(i / 12), (i % 12) + 1)!);
  for (const m of all) expect([29, 30]).toContain(m.length);
  all.slice(1).forEach((m, i) => expect(m[0]).toBe(zone.addDays(all[i]![all[i]!.length - 1]!, 1)));
});

test('known dates', () => {
  expect(toHijri('2026-02-18')).toEqual({ year: 1447, month: 9, day: 1 });
  expect(toHijri('2026-06-16')).toEqual({ year: 1448, month: 1, day: 1 });
});

test('the offset moves the date shown, and a month moves with it', () => {
  expect(toHijri('2026-02-18', -1)).toEqual({ year: 1447, month: 8, day: 29 });
  expect(toHijri('2026-02-17', 1)).toEqual({ year: 1447, month: 9, day: 1 });
  for (const offset of [-3, -2, -1, 0, 1, 2, 3]) {
    const ramadan = hijriMonth(1447, 9, offset)!;
    expect(ramadan.map((d) => toHijri(d, offset))).toEqual(ramadan.map((_, i) => ({ year: 1447, month: 9, day: i + 1 })));
  }
});

test('Ramadan has 29 or 30 days, and both happen', () => {
  const lengths = Array.from({ length: 81 }, (_, i) => hijriMonth(1420 + i, 9)!.length);
  expect(new Set(lengths)).toEqual(new Set([29, 30]));
});

test('outside the table it is null, never a throw', () => {
  expect(toHijri('1999-04-16')).toBeNull();
  expect(toHijri('1999-04-16', 1)).toEqual({ year: 1420, month: 1, day: 1 });
  expect(toHijri('2077-11-16')).toMatchObject({ year: 1500, month: 12 });
  expect(toHijri('2077-11-17')).toBeNull();
  expect(toHijri('nonsense')).toBeNull();
  expect(toHijri('2026-01-01', 0.5)).toBeNull();
  expect(toHijri('2026-01-01', 4)).toBeNull();
  expect(hijriMonth(1419, 12)).toBeNull();
  expect(hijriMonth(1501, 1)).toBeNull();
  expect(hijriMonth(1447, 13)).toBeNull();
});

test('the day advances at Maghrib, only when the masjid wants it to', () => {
  const maghrib = zone.toInstant('2026-02-17', 1110, 'Asia/Kolkata');
  const at = (now: number, advanceAtMaghrib = true, m: number | null = maghrib) => hijriAt('2026-02-17', now, m, { offset: 0, advanceAtMaghrib })!;
  expect(at(maghrib - 1)).toMatchObject({ month: 8 });
  expect(at(maghrib)).toEqual({ year: 1447, month: 9, day: 1 });
  expect(at(maghrib, false)).toMatchObject({ month: 8 });
  expect(at(maghrib, true, null)).toMatchObject({ month: 8 });
});

test('three days is the most it moves', () => {
  expect(toHijri('2026-12-25', 3)).toEqual({ year: 1448, month: 7, day: 19 });
  expect(toHijri('2026-12-25', -3)).toEqual({ year: 1448, month: 7, day: 13 });
  expect(toHijri('2026-12-25', 4)).toBeNull();
});
