/** Text lines and columns of a photographed page, made straight. Works from the words alone, so it needs no picture. */
export interface Quad4 { x: number; y: number }
export interface Item {
  text: string; confidence: number;
  /** Middle and size in photo pixels, along and across the text. */
  x: number; y: number; w: number; h: number;
  /** Degrees from the page's own reading direction, -180 to 180. */
  turn: number;
  /** Column and row position on the flattened page. */
  u: number; v: number;
  /** Bounds in the photo, 0..1. */
  box: { x: number; y: number; w: number; h: number };
  /** Read again from an enlarged crop. */
  crop: boolean;
  /** Height of whatever is printed in that crop, as a part of the photo's height. */
  ink: number | null;
}
export interface Flat {
  items: Item[];
  /** From the flattened page to 0..1 of the photo. */
  toPhoto(u: number, v: number): { x: number; y: number };
}

export const median = (a: readonly number[]) => {
  const s = [...a].sort((p, q) => p - q);
  return s.length ? (s[(s.length - 1) >> 1]! + s[s.length >> 1]!) / 2 : NaN;
};
const wrap = (deg: number) => ((((deg + 180) % 360) + 360) % 360) - 180;

type Field = (x: number, y: number) => number;

/** Least squares for a few unknowns, dropping links that disagree with the rest. */
function fit(points: { x: number; y: number; slope: number }[], terms: ((x: number, y: number) => number)[]): Field {
  let used = points;
  let k = terms.map(() => 0);
  for (let round = 0; round < 5 && used.length >= terms.length * 3; round++) {
    const n = terms.length;
    const a = Array.from({ length: n }, () => new Array<number>(n + 1).fill(0));
    for (const p of used) {
      const t = terms.map((f) => f(p.x, p.y));
      for (let i = 0; i < n; i++) {
        for (let j = 0; j < n; j++) a[i]![j]! += t[i]! * t[j]!;
        a[i]![n]! += t[i]! * p.slope;
      }
    }
    for (let i = 0; i < n; i++) a[i]![i]! += 1e-3 * used.length; // keeps a direction with no evidence flat
    for (let i = 0; i < n; i++) {
      for (let r = 0; r < n; r++) {
        if (r === i) continue;
        const f = a[r]![i]! / a[i]![i]!;
        for (let j = i; j <= n; j++) a[r]![j]! -= f * a[i]![j]!;
      }
    }
    k = a.map((row, i) => row[n]! / row[i]!);
    const off = points.map((p) => Math.abs(p.slope - terms.reduce((s, f, i) => s + k[i]! * f(p.x, p.y), 0)));
    const limit = Math.max(0.004, 3 * median(off));
    used = points.filter((_, i) => off[i]! <= limit);
  }
  return (x, y) => terms.reduce((s, f, i) => s + k[i]! * f(x, y), 0);
}

const STEPS = 16;
/** Follows a line from (at, across) to `to`. */
function follow(slope: (at: number, across: number) => number, at: number, across: number, to: number): number {
  const d = (to - at) / STEPS;
  for (let i = 0; i < STEPS; i++) {
    const s = slope(at, across);
    across += ((s + slope(at + d, across + s * d)) / 2) * d;
    at += d;
  }
  return across;
}

export interface RawToken { text: string; confidence: number; quad: Quad4[]; crop?: boolean; ink?: number }

export function straighten(tokens: readonly RawToken[], width: number, height: number, isCell: (text: string) => boolean): Flat {
  const raw = tokens.filter((t) => t.quad.length === 4 && (t.crop || t.text.trim())).map((t) => {
    const q = t.quad.map((p) => ({ x: p.x * width, y: p.y * height }));
    const [a, b, c, d] = q as [Quad4, Quad4, Quad4, Quad4];
    const xs = t.quad.map((p) => p.x), ys = t.quad.map((p) => p.y);
    return {
      t, x: (a.x + b.x + c.x + d.x) / 4, y: (a.y + b.y + c.y + d.y) / 4,
      w: (Math.hypot(b.x - a.x, b.y - a.y) + Math.hypot(c.x - d.x, c.y - d.y)) / 2,
      h: (Math.hypot(d.x - a.x, d.y - a.y) + Math.hypot(c.x - b.x, c.y - b.y)) / 2,
      angle: (Math.atan2(b.y - a.y + c.y - d.y, b.x - a.x + c.x - d.x) * 180) / Math.PI,
      box: { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) },
    };
  });
  // The photo may be on its side: most of the text decides which way is up.
  const votes = [0, 90, 180, -90].map((q) => ({ q, n: raw.filter((r) => !r.t.crop && Math.abs(wrap(r.angle - q)) < 45).reduce((s, r) => s + r.t.text.length, 0) }));
  const quarter = votes.reduce((best, v) => (v.n > best.n ? v : best)).q;
  const near = raw.filter((r) => !r.t.crop && r.t.text.length > 2 && Math.abs(wrap(r.angle - quarter)) < 30);
  const tilt = quarter + (near.length ? median(near.map((r) => wrap(r.angle - quarter))) : 0);
  const [cos, sin] = [Math.cos((-tilt * Math.PI) / 180), Math.sin((-tilt * Math.PI) / 180)];
  const size = Math.max(width, height);
  const turnIn = (x: number, y: number) => ({ x: ((x - width / 2) * cos - (y - height / 2) * sin) / size, y: ((x - width / 2) * sin + (y - height / 2) * cos) / size });

  const items = raw.map((r) => ({
    text: r.t.text.trim(), confidence: r.t.confidence, ...turnIn(r.x, r.y), w: r.w / size, h: r.h / size, turn: r.t.crop ? 0 : wrap(r.angle - tilt), u: 0, v: 0, box: r.box, crop: !!r.t.crop, ink: r.t.ink === undefined ? null : (r.t.ink * height) / size,
  }));
  const cells = items.filter((i) => !i.crop && Math.abs(i.turn) < 20 && isCell(i.text));

  let along: Field = () => 0, down: Field = () => 0;
  for (let round = 0; round < 3; round++) {
    const rows: { x: number; y: number; slope: number }[] = [], columns: typeof rows = [];
    for (const a of cells) {
      let right: Item | null = null, below: Item | null = null;
      for (const b of cells) {
        const dx = b.x - a.x, dy = b.y - a.y;
        if (dx > a.w * 0.7 && dx < a.h * 14 && Math.abs(dy - along(a.x, a.y) * dx) < a.h * (round ? 0.4 : 0.6) && (!right || b.x < right.x)) right = b;
        if (dy > a.h * 0.7 && dy < a.h * 5 && Math.abs(b.w - a.w) < a.h * 0.8 && Math.abs(dx - down(a.x, a.y) * dy) < a.h * 0.45 && (!below || b.y < below.y)) below = b;
      }
      if (right) rows.push({ x: (a.x + right.x) / 2, y: (a.y + right.y) / 2, slope: (right.y - a.y) / (right.x - a.x) });
      if (below) columns.push({ x: (a.x + below.x) / 2, y: (a.y + below.y) / 2, slope: (below.x - a.x) / (below.y - a.y) });
    }
    along = fit(rows, [() => 1, (x) => x, (_, y) => y, (x, y) => x * y, (x) => x * x]);
    down = fit(columns, [() => 1, (x) => x, (_, y) => y, (x, y) => x * y, (_, y) => y * y]);
  }
  const x0 = cells.length ? median(cells.map((c) => c.x)) : 0, y0 = cells.length ? median(cells.map((c) => c.y)) : 0;
  const U = (x: number, y: number) => follow((at, across) => down(across, at), y, x, y0);
  const V = (x: number, y: number) => follow(along, x, y, x0);
  for (const i of items) [i.u, i.v] = [U(i.x, i.y), V(i.x, i.y)];
  return {
    items,
    toPhoto(u, v) {
      let x = u, y = v;
      for (let i = 0; i < 12; i++) [x, y] = [x + u - U(x, y), y + v - V(x, y)];
      return { x: ((x * cos + y * sin) * size + width / 2) / width, y: ((-x * sin + y * cos) * size + height / 2) / height };
    },
  };
}
