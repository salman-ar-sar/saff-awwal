import { SELF_TEST_VECTORS, UnknownZoneError, dateParts, formatDate, isValid, listZones, offsetMinutes, sameZone, selfTest, zone } from '.';

test('every fixed vector holds on this engine', () => {
  expect(SELF_TEST_VECTORS.length).toBeGreaterThan(20);
  expect(selfTest()).toEqual([]);
});

describe('unknown zones fail loudly', () => {
  test.each(['Mars/Olympus', 'Asia/Nowhere', '', ' ', '+05:30', undefined, null])('%p', (tz) => {
    const bad = tz as string;
    expect(isValid(bad)).toBe(false);
    expect(() => zone.toInstant('2026-01-01', 0, bad)).toThrow(UnknownZoneError);
    expect(() => zone.toWall('2026-01-01', 0, bad)).toThrow(UnknownZoneError);
    expect(() => zone.today(bad, 0)).toThrow(UnknownZoneError);
    expect(() => offsetMinutes(0, bad)).toThrow(UnknownZoneError);
  });
});

/** Runs against a fresh copy of the module on a fake engine. The real formatter supplies the underlying clock. */
function onEngine(fake: (real: typeof Intl.DateTimeFormat) => unknown, run: (z: typeof import('.')) => void) {
  const real = Intl.DateTimeFormat;
  try {
    (Intl as { DateTimeFormat: unknown }).DateTimeFormat = fake(real);
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    jest.isolateModules(() => run(require('.')));
  } finally {
    (Intl as { DateTimeFormat: unknown }).DateTimeFormat = real;
  }
}
type Opts = Intl.DateTimeFormatOptions;

describe('known engine faults', () => {
  test('zones that throw until the default formatter is used', () => {
    onEngine((Real) => {
      let warm = false;
      return function (l?: string, o?: Opts) {
        if (o?.timeZone && !warm) throw new RangeError('Incorrect timeZone information provided');
        const f = new Real(l, o);
        return { format: (d: Date) => f.format(d), resolvedOptions: () => { warm = true; return f.resolvedOptions(); } };
      };
    }, (z) => expect(z.selfTest()).toEqual([]));
  });
  test('midnight printed as 24', () => {
    onEngine((Real) => function (l?: string, o?: Opts) {
      const f = new Real(l, o);
      return { format: (d: Date) => f.format(d).replace(/, 0?0:/, ', 24:'), resolvedOptions: () => f.resolvedOptions() };
    }, (z) => expect(z.selfTest()).toEqual([]));
  });
  test('12-hour text despite asking for 24', () => {
    onEngine((Real) => function (l?: string, o?: Opts) {
      const f = new Real(l, { ...o, hourCycle: 'h12' });
      return { format: (d: Date) => f.format(d), resolvedOptions: () => f.resolvedOptions() };
    }, (z) => expect(z.selfTest()).toEqual([]));
  });
  test('only the old name of a zone is known', () => {
    onEngine((Real) => function (l?: string, o?: Opts) {
      if (o?.timeZone === 'Asia/Kolkata') throw new RangeError('unknown');
      return new Real(l, o);
    }, (z) => expect(z.zone.toInstant('2026-12-25', 330, 'Asia/Kolkata')).toBe(Date.parse('2026-12-25T00:00:00Z')));
  });
  test('an unknown zone silently answered in UTC is refused', () => {
    onEngine((Real) => function (l?: string, o?: Opts) {
      try { return new Real(l, o); } catch { return new Real(l, { ...o, timeZone: 'UTC' }); }
    }, (z) => {
      expect(z.isValid('Mars/Olympus')).toBe(false);
      expect(z.isValid('UTC')).toBe(true);
    });
  });
  test('selfTest reports a wrong engine instead of throwing', () => {
    onEngine((Real) => function (l?: string, o?: Opts) { return new Real(l, o?.timeZone ? { ...o, timeZone: 'Asia/Dubai' } : o); },
      (z) => expect(z.selfTest().length).toBeGreaterThan(20));
  });
  test('an engine that cannot list zones still gives a list', () => {
    const intl = Intl as { supportedValuesOf?: unknown };
    const real = intl.supportedValuesOf;
    intl.supportedValuesOf = undefined;
    try { expect(listZones()).toContain('Asia/Kolkata'); } finally { intl.supportedValuesOf = real; }
  });
});

test('listZones gives modern names, each of them usable', () => {
  const zones = listZones();
  expect(zones.length).toBeGreaterThan(400);
  expect(zones).toEqual(expect.arrayContaining(['Asia/Kolkata', 'Europe/London', 'Africa/Cairo', 'Asia/Riyadh', 'Pacific/Apia']));
  expect(zones).not.toContain('Asia/Calcutta');
  expect(zones.filter((z) => !isValid(z))).toEqual([]);
});

describe('dates', () => {
  test.each([
    ['2026-12-31', 1, '2027-01-01'], ['2028-02-28', 1, '2028-02-29'], ['2027-02-28', 1, '2027-03-01'],
    ['2026-03-29', -1, '2026-03-28'], ['2026-01-01', 365, '2027-01-01'],
  ])('%s %+i days is %s', (d, n, out) => expect(zone.addDays(d, n)).toBe(out));

  test('Friday', () => { // 2026-12-25 is a Friday
    expect(zone.isFriday('2026-12-25')).toBe(true);
    expect(zone.isFriday('2026-12-24')).toBe(false);
    expect(zone.isFriday('2026-12-26')).toBe(false);
  });

  test.each(['2026-02-30', '2026-13-01', '26-01-01', '2026-1-1', ''])('rejects %p', (d) => {
    expect(() => zone.addDays(d, 0)).toThrow(RangeError);
    expect(() => zone.isFriday(d)).toThrow(RangeError);
  });

  test('today is the masjid date, not the UTC one', () => {
    const now = Date.parse('2026-12-24T20:00:00Z');
    expect(zone.today('Asia/Kolkata', now)).toBe('2026-12-25');
    expect(zone.today('America/New_York', now)).toBe('2026-12-24');
    expect(zone.today('Pacific/Apia', now)).toBe('2026-12-25');
  });
});

test.each([NaN, 1.5, 2880, -1441, 1_700_000_000_000])('toInstant rejects %p as wall minutes', (at) => {
  expect(() => zone.toInstant('2026-01-01', at, 'UTC')).toThrow(RangeError);
});

test('toWall shows the minute a clock shows, and goes below 0 before the date', () => {
  expect(zone.toWall('2026-12-25', Date.parse('2026-12-25T00:00:59Z'), 'UTC')).toBe(0);
  expect(zone.toWall('2026-12-25', Date.parse('2026-12-24T23:50:00Z'), 'UTC')).toBe(-10);
  expect(zone.toInstant('2026-12-25', -10, 'UTC')).toBe(Date.parse('2026-12-24T23:50:00Z'));
});

test('every existing clock time survives a round trip on clock-change dates', () => {
  for (const [tz, date, gapStart, gapEnd] of [
    ['Europe/London', '2026-03-29', 60, 120], ['Europe/London', '2026-10-25', 0, 0],
    ['Australia/Lord_Howe', '2026-10-04', 120, 150], ['America/Havana', '2026-03-08', 0, 60],
  ] as const) {
    for (let at = 0; at < 1440; at += 5) {
      const back = zone.toWall(date, zone.toInstant(date, at, tz), tz);
      const skipped = at >= gapStart && at < gapEnd;
      expect([tz, date, at, back]).toEqual([tz, date, at, skipped ? at + gapEnd - gapStart : at]);
    }
  }
});

describe('display dates', () => {
  test('English and Arabic', () => {
    expect(formatDate('2026-12-25', 'en')).toBe('Friday, 25 December 2026');
    expect(formatDate('2026-12-25', 'ar')).toBe('الجمعة، 25 ديسمبر 2026');
    expect(formatDate('2026-12-25', 'ar', { digits: 'arabic' })).toBe('الجمعة، ٢٥ ديسمبر ٢٠٢٦');
    expect(formatDate('2026-12-05', 'en', { weekday: false, year: false })).toBe('5 December');
  });
  test('names agree with ICU for every weekday and month', () => {
    for (const lang of ['en', 'ar'] as const) {
      const name = (d: string, o: Opts) => new Intl.DateTimeFormat(lang, { timeZone: 'UTC', ...o }).format(new Date(`${d}T00:00:00Z`));
      for (let i = 0; i < 12; i++) {
        const d = `2026-${String(i + 1).padStart(2, '0')}-${String(i + 1).padStart(2, '0')}`;
        expect(dateParts(d, lang)).toMatchObject({ month: name(d, { month: 'long' }), weekday: name(d, { weekday: 'long' }) });
      }
      for (let i = 0; i < 7; i++) {
        const d = zone.addDays('2026-12-20', i);
        expect(dateParts(d, lang).weekday).toBe(name(d, { weekday: 'long' }));
      }
    }
  });
});

test('sameZone sees through old names, and never matches an unknown zone', () => {
  expect(sameZone('Asia/Calcutta', 'Asia/Kolkata')).toBe(true);
  expect(sameZone('Europe/Kyiv', 'Europe/Kiev')).toBe(true);
  expect(sameZone('Etc/UTC', 'UTC')).toBe(true);
  expect(sameZone('Asia/Kolkata', 'Asia/Karachi')).toBe(false);
  expect([sameZone(null, 'Asia/Kolkata'), sameZone(undefined, 'UTC')]).toEqual([false, false]);
});
