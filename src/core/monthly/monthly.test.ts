import type { MonthlyField, MonthlyScan } from '../types';
import { zone } from '../zone/zone';
import { cellsToReread, guessColumns, parse, withReread, type CellRead, type ConfirmedColumns, type Meaning, type PageText, type RawToken } from './index';

/** A made-up timetable, printed as the words a text reader would return. */
type Cell = string | null | { text: string; /** Rows below the first that it also stands for. */ span: number };
interface Column { head: string; at: number; cell: (n: number, date: string) => Cell }
interface Print { from?: string; days?: number; title?: string; columns: Column[]; lines?: { after: number; text: string }[]; foot?: string; warp?: (x: number, y: number) => [number, number]; pitch?: number }

const [WIDTH, HEIGHT, TOP] = [1400, 1600, 220];
function print({ from = '2027-01-01', days = 31, title = 'January 2027', columns, lines = [], foot, warp = (x, y) => [x, y], pitch = 38 }: Print): PageText {
  const tokens: RawToken[] = [];
  const word = (text: string, x: number, y: number) => {
    const w = text.length * 5.5, h = 9;
    const quad = [[x - w, y - h], [x + w, y - h], [x + w, y + h], [x - w, y + h]].map(([a, b]) => { const [p, q] = warp(a!, b!); return { x: p / WIDTH, y: q / HEIGHT }; });
    tokens.push({ text, confidence: 1, quad });
  };
  const line = (text: string, x: number, y: number) => {
    let at = x;
    for (const w of text.split(' ')) { word(w, at + w.length * 5.5, y); at += (w.length + 1) * 11; }
  };
  line(title, 400, 60);
  for (const c of columns) c.head.split('/').forEach((h, i) => word(h, c.at, 140 + i * 30));
  const y = (n: number) => TOP + (n + lines.filter((l) => l.after < n).length) * pitch;
  for (let n = 0; n < days; n++) for (const c of columns) {
    const cell = c.cell(n, zone.addDays(from, n));
    if (typeof cell === 'string') cell.split(' ').forEach((t, i, all) => word(t, c.at + (i - (all.length - 1) / 2) * 44, y(n)));
    else if (cell) word(cell.text, c.at, (y(n) + y(n + cell.span)) / 2);
  }
  for (const l of lines) line(l.text, 200, TOP + (l.after + 1 + lines.filter((o) => o.after < l.after).length) * pitch);
  if (foot) line(foot, 150, y(days - 1) + 110);
  return { tokens, width: WIDTH, height: HEIGHT };
}

const clock = (at: number, h24 = false) => `${h24 ? String(Math.floor(at / 60)).padStart(2, '0') : ((Math.floor(at / 60) + 11) % 12) + 1}:${String(at % 60).padStart(2, '0')}`;
const day = (date: string) => Number(date.slice(8));
const NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const weekday = (date: string) => NAMES[new Date(`${date}T00:00:00Z`).getUTCDay()]!;

const ADHAN = {
  fajr: (n: number) => 370 - Math.round(n * 0.5), sunrise: (n: number) => 480 - Math.round(n * 0.8), dhuhr: (n: number) => 731 + Math.round(n * 0.3),
  asr: (n: number) => 850 + Math.round(n * 1.4), maghrib: (n: number) => 965 + Math.round(n * 1.6), isha: (n: number) => 1060 + Math.round(n * 1.3),
};
type Adhan = keyof typeof ADHAN;
const X: Record<string, number> = { date: 60, day: 130, hijri: 200, fajr: 290, fajrIqama: 380, sunrise: 470, dhuhr: 560, dhuhrIqama: 650, asr: 740, asrIqama: 830, maghrib: 920, maghribIqama: 1010, isha: 1100, ishaIqama: 1190 };
const HEADS: Record<Adhan, string> = { fajr: 'Fajr', sunrise: 'Sunrise', dhuhr: 'Zuhr', asr: 'Asr', maghrib: 'Maghrib', isha: 'Isha' };

const dates: Column[] = [{ head: 'Date', at: X.date!, cell: (_, d) => String(day(d)) }, { head: 'Day', at: X.day!, cell: (_, d) => weekday(d) }];
const adhan = (f: Adhan, h24 = false): Column => ({ head: `${HEADS[f]}/Begins`, at: X[f]!, cell: (n) => clock(ADHAN[f](n), h24) });
const iqama = (f: Exclude<Adhan, 'sunrise'>, cell: Column['cell'], head = 'Jamaat'): Column => ({ head: `${HEADS[f]}/${head}`, at: X[`${f}Iqama`]!, cell });
const ADHANS = Object.keys(ADHAN) as Adhan[];
const table = (...extra: Column[]) => [...dates, ...ADHANS.map((f) => adhan(f)), ...extra].sort((a, b) => a.at - b.at);

const confirm = (pages: PageText[]): ConfirmedColumns => Object.fromEntries(guessColumns(pages).columns.map((c) => [c.key, c.meaning]));
const meanings = (pages: PageText[]) => guessColumns(pages).columns.map((c) => c.meaning);
const read = (pages: PageText[], month = '2027-01', columns = confirm(pages)) => parse(pages, month, columns);
const at = (scan: MonthlyScan, date: string, f: MonthlyField) => { const c = scan.rows.find((r) => r.date === date)?.cells[f]; return c?.status === 'read' ? c.at : null; };
const column = (scan: MonthlyScan, f: MonthlyField) => scan.rows.map((r) => at(scan, r.date!, f));
const codes = (scan: MonthlyScan) => scan.issues.map((i) => i.code);
/** Every printed Adhan is there, and right. */
const adhansRight = (scan: MonthlyScan, days = 31) => ADHANS.forEach((f) => expect(column(scan, f)).toEqual(Array.from({ length: days }, (_, n) => ADHAN[f](n))));

/** The second look at a crop: `text` for what is there, and otherwise paper, with a small mark in it or not. */
const crop = (text: string, mark = false): CellRead => ({ text, confidence: text ? 1 : 0, grey: Array.from({ length: 768 }, (_, i) => (mark && i % 32 > 12 && i % 32 < 18 && Math.floor(i / 32) > 10 && Math.floor(i / 32) < 13 ? 40 : 230)) });
/** Two passes, as the app does it. `look` answers for a box by its middle in page units. */
function twice(page: PageText, look: (x: number, y: number) => CellRead | null = () => crop(''), month = '2027-01') {
  const columns = confirm([page]);
  const boxes = cellsToReread(parse([page], month, columns));
  return parse(withReread([page], boxes, boxes.map(({ box: b }) => look((b.x + b.w / 2) * WIDTH, (b.y + b.h / 2) * HEIGHT))), month, columns);
}

describe('columns', () => {
  const pairs = table(iqama('fajr', () => '6:45'), iqama('dhuhr', () => '1:15'), iqama('asr', (n) => clock(ADHAN.asr(n) + 20)), iqama('maghrib', (n) => clock(ADHAN.maghrib(n) + 5)), iqama('isha', () => '7:45'));
  const expected: Meaning[] = ['fajr', 'fajrIqama', 'sunrise', 'dhuhr', 'dhuhrIqama', 'asr', 'asrIqama', 'maghrib', 'maghribIqama', 'isha', 'ishaIqama'];

  test('Begins and Jamaat pairs, with samples and a box for the user to check', () => {
    const guess = guessColumns([print({ columns: pairs })]);
    expect(guess.columns.map((c) => c.meaning)).toEqual(expected);
    expect(guess.columns[0]).toMatchObject({ samples: ['6:10', '6:02', '5:55'], heading: 'Fajr Begins', page: 0 });
    expect(guess.columns.every((c) => c.confidence > 0.5 && c.box.w > 0 && c.box.x >= 0)).toBe(true);
    expect(guess.months[0]!.month).toBe('2027-01');
  });
  test('Adhan and Iqama as headings', () => {
    const us = pairs.map((c) => ({ ...c, head: c.head.replace('Begins', 'Adhan').replace('Jamaat', 'Iqamah') }));
    expect(meanings([print({ columns: us })])).toEqual(expected);
  });
  test('read from the right', () => {
    const page = print({ columns: pairs.map((c) => ({ ...c, at: 1300 - c.at })) });
    expect(meanings([page])).toEqual([...expected].reverse());
    adhansRight(read([page]));
  });
  test('two Asr columns: the later one is left out', () => {
    const columns = table({ head: 'Asr/Hanafi', at: X.asrIqama!, cell: (n) => clock(ADHAN.asr(n) + 45) });
    const page = print({ columns });
    expect(meanings([page])).toEqual(['fajr', 'sunrise', 'dhuhr', 'asr', 'asrLater', 'maghrib', 'isha']);
    adhansRight(read([page]));
  });
  test('day, weekday and Hijri numbers are never times', () => {
    const page = print({ columns: table({ head: 'Rajab', at: X.hijri!, cell: (n) => String(((n + 21) % 30) + 1) }) });
    expect(meanings([page])).toEqual(ADHANS);
    adhansRight(read([page]));
  });
  test('the Hijri column does not become the date when most Gregorian numbers are missing', () => {
    const page = print({ columns: table({ head: 'Hijri', at: X.hijri!, cell: (n) => String(((n + 21) % 30) + 1) }).map((c) => (c.head === 'Date' ? { ...c, cell: (n: number, d: string) => (n % 5 ? null : String(day(d))) } : c)) });
    const scan = read([page]);
    for (const r of scan.rows) if (r.date) expect(at(scan, r.date, 'sunrise')).toBe(ADHAN.sunrise(day(r.date) - 1));
  });
  test('the user decides: a column can be left out, but two cannot be the same', () => {
    const pages = [print({ columns: table() })], columns = confirm(pages);
    const [first, second] = Object.keys(columns);
    expect(read(pages, '2027-01', { ...columns, [first!]: null }).rows[0]!.cells.fajr).toBeUndefined();
    expect(() => read(pages, '2027-01', { ...columns, [first!]: columns[second!]! })).toThrow(RangeError);
  });
  test('a column confirmed as the wrong prayer is not used', () => {
    const pages = [print({ columns: table() })], columns = confirm(pages);
    const swapped: ConfirmedColumns = Object.fromEntries(Object.entries(columns).map(([k, m]) => [k, m === 'fajr' ? 'asr' as const : m === 'asr' ? 'fajr' as const : m]));
    const scan = read(pages, '2027-01', swapped);
    expect(column(scan, 'asr').every((v) => v === null)).toBe(true);
  });
});

describe('clock', () => {
  test('24 hours', () => adhansRight(read([print({ columns: [...dates, ...ADHANS.map((f) => adhan(f, true))] })])));
  test('AM and PM', () => {
    const columns = [...dates, ...ADHANS.map((f): Column => ({ ...adhan(f), at: 200 + ADHANS.indexOf(f) * 180, cell: (n) => `${clock(ADHAN[f](n))} ${ADHAN[f](n) < 720 ? 'AM' : 'PM'}` }))];
    adhansRight(read([print({ columns })]));
  });
  test('Dhuhr on both sides of noon', () => {
    const page = print({ columns: table().map((c) => (c.at === X.dhuhr ? { ...c, cell: (n: number) => clock(710 + n) } : c)) });
    expect(column(read([page]), 'dhuhr')).toEqual(Array.from({ length: 31 }, (_, n) => 710 + n));
  });
  test('I, l and | are 1 in number columns only', () => {
    const page = print({ columns: table() });
    const odd = { ...page, tokens: page.tokens.map((t, i) => (/^\d+:\d+$|^\d+$/.test(t.text) && i % 6 === 0 ? { ...t, text: t.text.replace(/1/g, 'Il|'[i % 3]!) } : t)) };
    adhansRight(read([odd]));
    expect(odd.tokens.some((t) => /[Il|]:|:\d?[Il|]/.test(t.text))).toBe(true);
  });
  test('clocks going forward', () => {
    const shift = (n: number) => (n >= 27 ? 60 : 0);
    const page = print({ from: '2027-03-01', title: 'March 2027', columns: [...dates, ...ADHANS.map((f): Column => ({ ...adhan(f), cell: (n) => clock(ADHAN[f](n) + shift(n)) }))] });
    const scan = read([page], '2027-03');
    expect(column(scan, 'maghrib')).toEqual(Array.from({ length: 31 }, (_, n) => ADHAN.maghrib(n) + shift(n)));
    expect(scan.rows.filter((r) => r.issues.some((i) => i.code === 'clock_change')).map((r) => r.date)).toEqual(['2027-03-28']);
  });
});

describe('Iqama cells that say more than one day', () => {
  /** One time in the middle of the days it covers. */
  const blocks = (list: [number, string][]): Column['cell'] => (n) => {
    let from = 0;
    for (const [days, text] of list) { if (n === from) return { text, span: days - 1 }; from += days; }
    return null;
  };
  test('merged', () => {
    const page = print({ columns: table(iqama('fajr', blocks([[9, '6:45'], [14, '6:30'], [8, '6:20']]))) });
    // The other days may hold a time the reader missed, so nothing is carried to them until they have been looked at.
    expect(column(read([page]), 'fajrIqama').filter((v) => v !== null).length).toBeLessThanOrEqual(3);
    const scan = twice(page);
    expect(column(scan, 'fajrIqama')).toEqual([...Array(9).fill(405), ...Array(14).fill(390), ...Array(8).fill(380)]);
    expect(scan.rows[0]!.cells.fajrIqama).toMatchObject({ carried: 'merged', text: '6:45' });
  });
  test('merged, but the reader missed two of three', () => {
    const page = print({ columns: table(iqama('fajr', blocks([[9, '6:45'], [13, '6:30'], [9, '6:20']]))) });
    const missing = { ...page, tokens: page.tokens.filter((t) => t.text !== '6:45' && t.text !== '6:20') };
    const tall: CellRead = { ...crop(''), grey: Array.from({ length: 768 }, (_, i) => (i % 32 > 8 && i % 32 < 24 && Math.floor(i / 32) > 4 && Math.floor(i / 32) < 20 && i % 3 ? 40 : 230)) };
    const scan = twice(missing, (_, y) => ([4, 26].some((n) => Math.abs(y - TOP - n * 38) < 19) ? tall : crop('')));
    expect(column(scan, 'fajrIqama').every((v) => v === null || v === 390)).toBe(true);
    expect(at(scan, '2027-01-02', 'fajrIqama')).toBeNull();
  });
  const starts = (times: Record<number, string>, rest: string | null): Column['cell'] => (n) => times[n] ?? rest;
  const wanted = [...Array(10).fill(405), ...Array(12).fill(390), ...Array(9).fill(380)];
  test.each(['"', 'do.', '↓', '″'])('ditto marks: %s', (mark) => {
    const scan = twice(print({ columns: table(iqama('fajr', starts({ 0: '6:45', 10: '6:30', 22: '6:20' }, mark))) }));
    expect(column(scan, 'fajrIqama')).toEqual(wanted);
    expect(scan.rows[1]!.cells.fajrIqama!.carried).toBe('ditto');
    expect(scan.rows[10]!.cells.fajrIqama!.carried).toBeNull();
  });
  test('blank below a time', () => {
    // Two times together, so that they cannot be the middles of merged cells.
    const page = print({ columns: table(iqama('fajr', starts({ 0: '6:45', 10: '6:30', 22: '6:20' }, null)), iqama('isha', starts({ 0: '7:15', 2: '7:20', 20: '7:45' }, null))) });
    const scan = twice(page);
    expect(column(scan, 'ishaIqama')).toEqual([1155, 1155, ...Array(18).fill(1160), ...Array(11).fill(1185)]);
    expect(column(scan, 'fajrIqama').every((v, n) => v === null || v === wanted[n])).toBe(true);
    // Not looked at again: nothing is carried.
    expect(at(read([page]), '2027-01-05', 'ishaIqama')).toBeNull();
  });
  test('dashes mean none that day, not "as above"', () => {
    const scan = twice(print({ columns: table(iqama('dhuhr', (_, d) => (weekday(d) === 'Fri' ? '1:30' : '---'))) }));
    for (const r of scan.rows) expect(at(scan, r.date!, 'dhuhrIqama')).toBe(weekday(r.date!) === 'Fri' ? 810 : null);
  });
  test('"+5" counts from the Adhan of that day', () => {
    const scan = read([print({ columns: table(iqama('maghrib', () => '+5')) })]);
    expect(column(scan, 'maghribIqama')).toEqual(Array.from({ length: 31 }, (_, n) => ADHAN.maghrib(n) + 5));
    expect(scan.rows[3]!.cells.maghribIqama!.offset).toBe(5);
  });
  test('"5 min after" across the month', () => {
    const words = '5 min after adhan'.split(' ');
    const scan = twice(print({ columns: table(iqama('maghrib', (n) => words[n - 14] ?? null)) }));
    const got = column(scan, 'maghribIqama');
    expect(got.every((v, n) => v === null || v === ADHAN.maghrib(n) + 5)).toBe(true);
  });
  test('"Iqamah change from" rows between two days', () => {
    const page = print({
      columns: table(iqama('fajr', starts({ 0: '6:45' }, null)), iqama('isha', starts({ 0: '7:30' }, null))),
      lines: [{ after: 13, text: 'Iqamah change from 15 Jan: Fajr 6:30, Isha 7:45' }],
    });
    const scan = twice(page);
    adhansRight(scan);
    expect(column(scan, 'fajrIqama')).toEqual([...Array(14).fill(405), ...Array(17).fill(390)]);
    expect(column(scan, 'ishaIqama')).toEqual([...Array(14).fill(1170), ...Array(17).fill(1185)]);
    expect(scan.rows[20]!.cells.fajrIqama!.carried).toBe('change');
    expect(scan.notes.every((n) => n.about === 'iqama')).toBe(true);
  });
  test('a change row that names another day than the one below it carries nothing', () => {
    const page = print({ columns: table(iqama('fajr', starts({ 0: '6:45' }, null))), lines: [{ after: 13, text: 'Iqamah change from 20 Jan: Fajr 6:30' }] });
    expect(column(twice(page), 'fajrIqama').slice(14).every((v) => v === null)).toBe(true);
  });
  test('the same clock time all month is reported', () => {
    const scan = read([print({ columns: table(iqama('dhuhr', (_, d) => (weekday(d) === 'Fri' ? '1:00' : '1:15')), iqama('isha', (n) => (n < 20 ? '7:30' : '7:45'))) })]);
    expect(scan.fixedIqama).toEqual([{ field: 'dhuhrIqama', at: 795 }]);
  });
  test("Jumu'ah in a footnote is shown, never used", () => {
    const scan = read([print({ columns: table(), foot: "Jumu'ah Khutbah 1:15 Salah 1:30" })]);
    expect(scan.notes).toMatchObject([{ about: 'jumuah', text: "Jumu'ah Khutbah 1:15 Salah 1:30", page: 0 }]);
    adhansRight(scan);
  });
  test("a Jumu'ah column", () => {
    const page = print({ columns: table({ head: "Jumu'ah/Khutbah", at: 1290, cell: (_, d) => (weekday(d) === 'Fri' ? '1:15' : null) }) });
    const keys = guessColumns([page]).columns, last = keys[keys.length - 1]!;
    const columns = { ...confirm([page]), ...(keys.length > 6 ? { [last.key]: 'khutbah' as const } : {}) };
    const scan = read([page], '2027-01', columns);
    adhansRight(scan);
    for (const r of scan.rows) expect([null, weekday(r.date!) === 'Fri' ? 795 : null]).toContain(at(scan, r.date!, 'khutbah'));
  });
});

describe('dates', () => {
  test.each([['2027-02', 28], ['2028-02', 29], ['2027-04', 30], ['2027-01', 31]] as const)('%s has %i days', (month, days) => {
    const title = `${['January', 'February', 'March', 'April'][Number(month.slice(5)) - 1]} ${month.slice(0, 4)}`;
    const page = print({ from: `${month}-01`, days, title, columns: table() });
    expect(guessColumns([page]).months[0]!.month).toBe(month);
    const scan = read([page], month);
    adhansRight(scan, days);
    expect([scan.rows.length, scan.rows[days - 1]!.date, scan.issues]).toEqual([days, `${month}-${days}`, []]);
  });
  test('a misread day number moves nothing', () => {
    const page = print({ columns: table().map((c) => (c.head === 'Date' ? { ...c, cell: (n: number, d: string) => (n === 6 ? '1' : n === 20 ? '27' : String(day(d))) } : c)) });
    adhansRight(read([page]));
  });
  test('the wrong month or year is refused', () => {
    const page = print({ columns: table() });
    for (const month of ['2027-02', '2026-01', '2028-01', '2026-12']) {
      const scan = read([page], month);
      expect(codes(scan)).toContain('weekdays_disagree');
      expect(scan.rows.every((r) => r.date === null)).toBe(true);
    }
    expect(() => read([page], '2027-13')).toThrow(RangeError);
  });
  test('no year on the page: the user is asked about this year and the next', () => {
    const page = print({ title: 'January', columns: table() });
    expect(guessColumns([page]).months).toEqual([]);
    expect(guessColumns([page], '2026-12-20').months[0]!.month).toBe('2027-01');
  });
  test('two photos that overlap', () => {
    const part = (first: number, last: number) => print({ from: `2027-01-${String(first).padStart(2, '0')}`, days: last - first + 1, columns: table().map((c) => ({ ...c, cell: (n: number, d: string) => c.cell(n + first - 1, d) })) });
    const scan = read([part(14, 31), part(1, 18)]);
    adhansRight(scan);
    expect([codes(scan), scan.rows[0]!.page, scan.rows[30]!.page]).toEqual([[], 1, 0]);

    const other = part(1, 18);
    const wrong = { ...other, tokens: other.tokens.map((t) => (t.text === clock(ADHAN.dhuhr(15)) ? { ...t, text: clock(ADHAN.dhuhr(15) + 1) } : t)) };
    const doubtful = read([part(14, 31), wrong]);
    for (const r of doubtful.rows) expect([null, ADHAN.dhuhr(day(r.date!) - 1), ADHAN.dhuhr(day(r.date!) - 1) + 1]).toContain(at(doubtful, r.date!, 'dhuhr'));
    expect(doubtful.rows.flatMap((r) => r.issues.map((i) => i.code))).toContain('pages_disagree');
  });
  test('two photos with days missing between them', () => {
    const part = (first: number, days: number) => print({ from: `2027-01-${String(first).padStart(2, '0')}`, days, columns: table().map((c) => ({ ...c, cell: (n: number, d: string) => c.cell(n + first - 1, d) })) });
    const scan = read([part(1, 12), part(16, 16)]);
    expect([scan.rows.length, codes(scan)]).toEqual([28, ['rows_missing']]);
  });
});

describe('checks mark, and never correct', () => {
  const change = (page: PageText, column: string, row: number, text: string): PageText => {
    const [x, y] = [X[column]! / WIDTH, (TOP + row * 38) / HEIGHT];
    return { ...page, tokens: page.tokens.map((t) => (Math.abs((t.quad[0]!.x + t.quad[1]!.x) / 2 - x) < 0.01 && Math.abs((t.quad[0]!.y + t.quad[2]!.y) / 2 - y) < 0.005 ? { ...t, text } : t)) };
  };
  test('a time off its neighbours', () => {
    const scan = read([change(print({ columns: table() }), 'sunrise', 10, '7:22')]);
    const row = scan.rows[10]!;
    expect(row.cells.sunrise).toMatchObject({ status: 'unsure', at: null, text: '7:22' });
    expect(row.issues).toContainEqual({ code: 'jump', field: 'sunrise', page: 0 });
    expect(row.cells.sunrise!.box.x + row.cells.sunrise!.box.w / 2).toBeCloseTo(X.sunrise! / WIDTH, 2);
  });
  test('several days misread alike do not vouch for each other', () => {
    let page = print({ columns: table() });
    for (const n of [9, 10, 11, 12, 13]) page = change(page, 'sunrise', n, clock(ADHAN.sunrise(n) - 20));
    const scan = read([page]);
    for (let n = 0; n < 31; n++) expect([null, ADHAN.sunrise(n)]).toContain(at(scan, `2027-01-${String(n + 1).padStart(2, '0')}`, 'sunrise'));
  });
  test('Iqama before its Adhan', () => {
    const scan = read([change(print({ columns: table(iqama('asr', () => '3:30')) }), 'asrIqama', 4, '2:00')]);
    expect(at(scan, '2027-01-05', 'asrIqama')).toBeNull();
    expect(scan.rows[4]!.issues.map((i) => i.code)).toContain('iqama_before_adhan');
    expect(at(scan, '2027-01-05', 'asr')).toBe(ADHAN.asr(4));
  });
  test('an Iqama seen on one day only', () => {
    const scan = read([change(print({ columns: table(iqama('isha', () => '7:30')) }), 'ishaIqama', 12, '7:50')]);
    expect(at(scan, '2027-01-13', 'ishaIqama')).toBeNull();
    expect(at(scan, '2027-01-12', 'ishaIqama')).toBe(1170);
  });
  test('an engine that is not sure is not believed', () => {
    const page = print({ columns: table() });
    const scan = read([{ ...page, tokens: page.tokens.map((t) => (t.text === '7:52' ? { ...t, confidence: 0.3 } : t)) }]);
    expect(column(scan, 'sunrise')).toContain(null);
  });
  test('a missing cell is filled by the second look, and only by a time that fits', () => {
    const page = print({ columns: table() });
    const missing = { ...page, tokens: page.tokens.filter((t) => t.text !== clock(ADHAN.fajr(8))) };
    const gone = Array.from({ length: 31 }, (_, n) => n).filter((n) => ADHAN.fajr(n) === ADHAN.fajr(8));
    expect(at(read([missing]), '2027-01-09', 'fajr')).toBeNull();
    expect(at(twice(missing, (x) => (Math.abs(x - X.fajr!) < 20 ? crop(clock(ADHAN.fajr(8))) : null)), '2027-01-09', 'fajr')).toBe(ADHAN.fajr(8));
    const wrong = twice(missing, (x) => (Math.abs(x - X.fajr!) < 20 ? crop('6:46') : null));
    for (const n of gone) expect(at(wrong, `2027-01-${String(n + 1).padStart(2, '0')}`, 'fajr')).toBeNull();
  });
});

describe('photos', () => {
  test.each([
    ['taken from the side', (x: number, y: number): [number, number] => { const w = 1 + x * 0.00015 + y * 0.0001; return [(x + 40) / w, (y + x * 0.06) / w]; }],
    ['of a curled page', (x: number, y: number): [number, number] => [x, y + 25 * Math.sin((x / WIDTH) * Math.PI)]],
    ['of a tilted page', (x: number, y: number): [number, number] => [x * 0.96 - y * 0.1 + 160, y * 0.9 + x * 0.1]],
  ])('%s', (_, warp) => {
    const page = print({ columns: table(iqama('dhuhr', () => '1:15')), warp });
    const scan = read([page]);
    adhansRight(scan);
    const cell = scan.rows[30]!.cells.isha!, [x, y] = warp(X.isha!, TOP + 30 * 38);
    expect(Math.hypot(cell.box.x + cell.box.w / 2 - x / WIDTH, cell.box.y + cell.box.h / 2 - y / HEIGHT)).toBeLessThan(0.01);
  });
  test('without a table', () => {
    const page = { ...print({ columns: dates }), tokens: print({ columns: dates }).tokens.slice(0, 12) };
    expect(guessColumns([page])).toEqual({ columns: [], months: [], issues: [{ code: 'no_table', page: 0 }] });
  });
});

describe('digits', () => {
  const written = (base: number, page: PageText) => ({ ...page, tokens: page.tokens.map((t) => ({ ...t, text: t.text.replace(/\d/g, (d) => String.fromCharCode(base + Number(d))) })) });
  test('Arabic', () => adhansRight(read([written(0x660, print({ columns: table() }))])));
  test('Persian is refused, by its own digits or by its missing 4', () => {
    const page = print({ columns: table() });
    const asVision = written(0x660, { ...page, tokens: page.tokens.map((t) => ({ ...t, text: t.text.replace(/4/g, '2') })) });
    for (const p of [written(0x6f0, page), asVision]) {
      expect(guessColumns([p])).toEqual({ columns: [], months: [], issues: [{ code: 'unsupported_digits', page: 0 }] });
      expect(parse([p], '2027-01', {}).rows).toEqual([]);
    }
  });
  test('Urdu words refuse Arabic digits', () => {
    const page = written(0x660, print({ columns: table() }));
    const urdu = { ...page, tokens: [...page.tokens, ...['جمعہ', 'اتوار پیر', 'ہفتہ'].map((text) => ({ ...page.tokens[0]!, text }))] };
    expect(guessColumns([urdu]).issues[0]!.code).toBe('unsupported_digits');
  });
  test('Arabic digits read as letters by a Latin engine are refused', () => {
    const page = print({ columns: table() });
    const junk = { ...page, tokens: page.tokens.map((t, i) => ({ ...t, text: /:/.test(t.text) && i % 4 ? `V:${'EO'[i % 2]}Y` : t.text })) };
    expect(guessColumns([junk]).issues[0]!.code).toBe('unsupported_digits');
  });
  test('2 and 3 are mixed up in Arabic digits: neither is believed', () => {
    const page = written(0x660, print({ columns: table(iqama('isha', (n) => (n > 9 && n < 16 ? '7:20' : '7:30'))) }));
    expect(column(read([page]), 'ishaIqama').every((v) => v === null)).toBe(true);
  });
});

describe('rows for several days', () => {
  const ranges = (each: number, length = 31, text = (a: number, b: number) => (a === b ? `${a}` : `${String(a).padStart(2, '0')}-${String(b).padStart(2, '0')}`)) =>
    print({ days: Math.ceil(length / each), columns: [{ head: 'Date', at: X.date!, cell: (n) => text(n * each + 1, Math.min(length, (n + 1) * each)) }, ...ADHANS.map((f) => ({ ...adhan(f), cell: (n: number) => clock(ADHAN[f](n)) }))] });

  test('two days to a row, and one day left at the end', () => {
    const scan = read([ranges(2)]);
    expect(codes(scan)).toEqual([]);
    expect(scan.rows.map((r) => Number(r.date!.slice(8)))).toEqual(Array.from({ length: 31 }, (_, i) => i + 1));
    expect(column(scan, 'fajr')).toEqual(Array.from({ length: 31 }, (_, i) => ADHAN.fajr(i >> 1)));
    expect(scan.rows[0]!.cells.fajr!.carried).toBeNull();
    expect(scan.rows[1]!.cells.fajr!.carried).toBe('merged');
  });
  test('three days to a row', () => {
    expect(column(read([ranges(3)]), 'isha')).toEqual(Array.from({ length: 31 }, (_, i) => ADHAN.isha(Math.floor(i / 3))));
  });
  test('a month that has no 31st gets no dates', () => {
    const scan = read([ranges(2)], '2027-04');
    expect(codes(scan)).toContain('dates_unclear');
    expect(scan.rows.every((r) => r.date === null)).toBe(true);
  });
  test('one misread range does not move the others', () => {
    const page = ranges(2);
    const tokens = page.tokens.map((t) => (t.text === '11-12' ? { ...t, text: '17-18' } : t));
    expect(column(read([{ ...page, tokens }]), 'asr')).toEqual(Array.from({ length: 31 }, (_, i) => ADHAN.asr(i >> 1)));
  });
  test('the last day is known from the line above when its own number is not read', () => {
    const page = ranges(2);
    const scan = read([{ ...page, tokens: page.tokens.filter((t) => t.text !== '31') }]);
    expect(scan.rows.at(-1)).toMatchObject({ date: '2027-01-31', cells: { fajr: { at: ADHAN.fajr(15) } } });
    expect(scan.rows).toHaveLength(31);
  });
  test('"01-02" as a day and a month is not a range', () => {
    const page = print({ columns: [{ head: 'Date', at: X.date!, cell: (n) => `${String(n + 1).padStart(2, '0')}-02` }, ...ADHANS.map((f) => adhan(f))] });
    expect(read([page], '2027-02').rows.length).toBeLessThanOrEqual(31);
    expect(read([page], '2027-02').rows.some((r) => Object.values(r.cells).some((c) => c.carried === 'merged'))).toBe(false);
  });
});
