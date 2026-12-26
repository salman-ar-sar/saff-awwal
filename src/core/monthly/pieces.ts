import type { RawToken } from './straighten';
import { clockOf, latin, rangeOf } from './text';

const PIECE = /^[0-9Il|]{0,2}[:.\-–—~]?[0-9Il|]{0,2}$/;
const whole = (text: string) => (clockOf(text) !== null && /[:.]/.test(latin(text).slice(1, -1))) || rangeOf(text) !== null;

/**
 * "12 . 15" and "01 - 03" printed with spaces come back in two or three pieces. They are put together where the pieces
 * stand close on one line and only make sense as one. A piece that already is a time or a range is left alone.
 */
export function joinPieces(tokens: readonly RawToken[], width: number, height: number): RawToken[] {
  const pieces = tokens.filter((t) => !t.crop && t.quad.length === 4 && t.text.trim() !== '' && PIECE.test(latin(t.text).trim()) && !whole(t.text)).map((t) => {
    const [a, b, c, d] = t.quad.map((p) => ({ x: p.x * width, y: p.y * height })) as [P, P, P, P];
    const w = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return { t, a, b, c, d, h: Math.hypot(d.x - a.x, d.y - a.y), along: { x: (b.x - a.x) / w, y: (b.y - a.y) / w } };
  });
  type Piece = (typeof pieces)[number];
  const wide = (p: Piece) => /\d/.test(latin(p.t.text));
  const used = new Set<Piece>();
  const after = (p: Piece, line: { h: number; along: P }): Piece | null => {
    let next: Piece | null = null, nearest = Infinity;
    for (const o of pieces) {
      if (o === p || used.has(o)) continue;
      const end = { x: (p.b.x + p.c.x) / 2, y: (p.b.y + p.c.y) / 2 }, start = { x: (o.a.x + o.d.x) / 2, y: (o.a.y + o.d.y) / 2 };
      const dx = start.x - end.x, dy = start.y - end.y;
      const ahead = dx * line.along.x + dy * line.along.y, aside = Math.abs(dy * line.along.x - dx * line.along.y);
      // A dot or a dash sits low or in the middle, with a box of its own size.
      if (ahead > -line.h * 0.35 && ahead < line.h * 0.95 && aside < line.h * (wide(p) && wide(o) ? 0.4 : 0.65) && ahead < nearest) [next, nearest] = [o, ahead];
    }
    return next;
  };
  const joined: RawToken[] = [];
  for (const first of pieces) {
    if (used.has(first) || !wide(first)) continue;
    const line = [first];
    // The longest that makes sense: "12." and "1" and "5" is not "12.1".
    let best: Piece[] | null = null;
    while (line.length < 4) {
      const next = after(line[line.length - 1]!, first);
      if (!next || line.includes(next)) break;
      line.push(next);
      const text = line.map((p) => latin(p.t.text).trim()).join('');
      if (whole(text)) best = [...line];
    }
    if (!best) continue;
    best.forEach((p) => used.add(p));
    const last = best[best.length - 1]!.t.quad, tall = best.reduce((x, y) => (y.h > x.h ? y : x));
    joined.push({
      text: best.map((p) => latin(p.t.text).trim()).join(''), confidence: Math.min(...best.map((p) => p.t.confidence)),
      quad: tall === first || wide(best[best.length - 1]!) ? [first.t.quad[0]!, last[1]!, last[2]!, first.t.quad[3]!] : first.t.quad,
    });
  }
  const gone = new Set([...used].map((p) => p.t));
  return [...tokens.filter((t) => !gone.has(t)), ...joined];
}

interface P { x: number; y: number }
