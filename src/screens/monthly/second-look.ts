import { cellsToReread, parse, withReread, type CellRead } from '@/core/monthly';
import type { Box } from '@/core/types';

import type { Columns, DraftPage, TimetableDraft } from './draft';

/** Few enough at a time that cancelling does not take long. */
const BATCH = 30;
const at = (page: number, { x, y }: { x: number; y: number }) => `${page}:${x}:${y}`;

/** The pages as they were first read. */
export const firstLook = (pages: readonly DraftPage[]): DraftPage[] => pages.map((p) => ({ ...p, tokens: p.tokens.filter((t) => !t.crop) }));

/**
 * Reads every doubtful cell once more from the photo, page by page, and returns the pages with what was found.
 * A cell already looked at, for other columns, is not read again. Null when it was cancelled.
 */
export async function secondLook(
  { pages, months }: Pick<TimetableDraft, 'pages' | 'months'>, month: string, columns: Columns,
  read: (page: number, boxes: Box[]) => Promise<(CellRead | null)[]>,
  { onProgress, cancelled }: { onProgress: (done: number, of: number) => void; cancelled: () => boolean },
): Promise<DraftPage[] | null> {
  const known = new Set(pages.flatMap((p, n) => p.tokens.filter((t) => t.crop).map((t) => at(n, t.quad[0]!))));
  const wanted = cellsToReread(parse(firstLook(pages), month, columns, months)).filter((c) => !known.has(at(c.page, c.box)));
  const cells: typeof wanted = [];
  const found: (CellRead | null)[] = [];
  for (let page = 0; page < pages.length; page++) {
    const own = wanted.filter((c) => c.page === page);
    for (let i = 0; i < own.length; i += BATCH) {
      if (cancelled()) return null;
      onProgress(cells.length, wanted.length);
      const batch = own.slice(i, i + BATCH);
      const results = await read(page, batch.map((c) => c.box));
      if (results.length !== batch.length) throw new Error('A second look came back with cells missing');
      cells.push(...batch);
      found.push(...results);
    }
  }
  if (cancelled()) return null;
  return withReread(pages, cells, found).map((p, n) => ({ ...p, digits: pages[n]!.digits }));
}
