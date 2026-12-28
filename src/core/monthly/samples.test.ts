import { existsSync, readdirSync, readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import { inflateSync } from 'zlib';

import type { MonthlyField, MonthlyScan } from '../types';
import { blocksOf, cellsToReread, guessColumns, parse, withReread, type CellRead, type ConfirmedColumns, type PageText } from './index';

/** What Apple Vision read on a Mac in photo-like copies of published timetables. See docs/MONTHLY-TIMETABLES.md. */
interface Fixture {
  source: string; set: 'tuned' | 'locked' | 'synthetic'; photo: string; month: string; right: number; columns: ConfirmedColumns; width: number; height: number;
  tokens: [string, number, ...number[]][]; boxes: number[][]; cells: ([string, number] | null)[]; grey: string;
}
/** Minutes per field; null where nothing is printed that day, -1 where the page has no such column. */
interface Truth { month: string; columns: (MonthlyField | null)[]; fields: MonthlyField[]; rows: Record<string, (number | null)[]> }

const FOLDER = join(__dirname, 'fixtures');
const json = <T>(path: string) => JSON.parse(readFileSync(path, 'utf8')) as T;
const truthOf = (name: string) => json<Truth>(join(FOLDER, `${name.split(/[._]?(?:clean|phone|whatsapp)/)[0]}.truth.json`));

function score(scan: MonthlyScan, truth: Truth) {
  const out = { of: 0, right: 0, empty: 0, wrong: [] as string[] };
  const seen = new Map(scan.rows.map((r) => [r.date, r]));
  for (const [date, times] of Object.entries(truth.rows)) times.forEach((want, i) => {
    if (want === -1) return;
    const field = truth.fields[i]!, cell = seen.get(date)?.cells[field];
    const at = cell?.status === 'read' ? cell.at : null;
    if (want !== null) out.of++;
    if (at === null) out.empty += want === null ? 0 : 1;
    else if (at === want) out.right++;
    else out.wrong.push(`${date} ${field}: ${at}, not ${want}`);
  });
  for (const row of scan.rows) if (row.date && !truth.rows[row.date]) for (const [f, c] of Object.entries(row.cells)) if (c.status === 'read') out.wrong.push(`${row.date} ${f}: no such day`);
  return out;
}

const files = readdirSync(FOLDER).filter((f) => f.endsWith('.json') && !f.endsWith('.truth.json'));
test.each(files)('%s: nothing silently wrong', (file) => {
  const f = json<Fixture>(join(FOLDER, file)), truth = truthOf(file);
  const page: PageText = {
    width: f.width, height: f.height,
    tokens: f.tokens.map(([text, confidence, ...q]) => ({ text, confidence, quad: [0, 2, 4, 6].map((i) => ({ x: q[i]! / 1e4, y: q[i + 1]! / 1e4 })) })),
  };
  const boxes = f.boxes.map(([x, y, w, h]) => ({ page: 0, box: { x: x! / 1e4, y: y! / 1e4, w: w! / 1e4, h: h! / 1e4 } }));
  const grey = inflateSync(Buffer.from(f.grey, 'base64'));
  let n = 0;
  const cells = f.cells.map((c): CellRead | null => (c ? { text: c[0], confidence: c[1], grey: [...grey.subarray(n * 768, ++n * 768)] } : null));

  const months = [...new Set(Object.keys(truth.rows).map((d) => d.slice(0, 7)))].sort(), blocks = blocksOf([page]);
  // Named apart only where a page prints two whole months: a stretch over two, or two halves of one, is one table to the user.
  if (blocks.length) expect(blocks).toHaveLength(months.length);
  if (blocks.length) expect(score(parse(withReread([page], boxes, cells), f.month, f.columns, Object.fromEntries(blocks.map((b, i) => [b.key, months[i]!]))), truth).wrong).toEqual([]);
  const guessed = guessColumns([page]);
  // The app proposes the right column nearly always; the user confirms the rest.
  expect(guessed.columns.filter((c) => c.meaning !== (f.columns[c.key] ?? null)).length).toBeLessThanOrEqual(2);
  const got = score(parse(withReread([page], boxes, cells), f.month, f.columns), truth);
  expect(got.wrong).toEqual([]);
  expect(got.right).toBeGreaterThanOrEqual(f.right - 3); // these files are rounded a little
});

/**
 * Scores another reader, such as ML Kit on an emulator: MONTHLY_TOKENS=<folder> npx jest src/core/monthly/samples
 * The folder holds <sample>_<photo>.tokens.json from ReadPhotosTest. The first run writes .boxes.json for the second look.
 */
const folder = process.env.MONTHLY_TOKENS;
(folder ? test : test.skip)('another reader', () => {
  const lines: string[] = [];
  for (const file of readdirSync(folder!).filter((f) => f.endsWith('.tokens.json'))) {
    const name = file.slice(0, -'.tokens.json'.length), path = (kind: string) => join(folder!, `${name}.${kind}.json`);
    const truth = truthOf(name), page = json<PageText>(path('tokens'));
    const { columns, issues } = guessColumns([page]);
    const byOrder = columns.length === truth.columns.length;
    const confirmed = Object.fromEntries(columns.map((c, i) => [c.key, byOrder ? truth.columns[i]! : c.meaning]));
    let scan = parse([page], truth.month, confirmed);
    const cells = cellsToReread(scan);
    const looked = existsSync(path('cells')) && existsSync(path('boxes'));
    if (looked) scan = parse(withReread([page], cells, json<(CellRead | null)[]>(path('cells'))), truth.month, confirmed);
    else writeFileSync(path('boxes'), JSON.stringify(cells.map((c) => c.box)));
    const s = score(scan, truth);
    lines.push(`${name}: ${s.right}/${s.of} right, ${s.wrong.length} wrong, ${s.empty} empty${looked ? '' : ' (first look)'}${byOrder ? '' : `, ${columns.length} columns, not ${truth.columns.length}`} ${issues.map((i) => i.code).join(' ')}`, ...s.wrong.slice(0, 10).map((w) => `   ${w}`));
  }
  process.stdout.write(`${lines.join('\n')}\n`);
});
