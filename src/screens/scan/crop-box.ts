import type { Box } from '@/core/types';

export type Edge = 'top' | 'bottom' | 'left' | 'right';
export const WHOLE: Box = { x: 0, y: 0, w: 1, h: 1 };
/** A part any smaller holds no timetable. */
const LEAST = 0.08;

const between = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n));

/** The edges a finger takes hold of: two at a corner, one along a side, none in the middle, where it moves the whole box. */
export function edgesAt(box: Box, x: number, y: number, reachX: number, reachY: number): Edge[] | 'inside' | null {
  const [left, right, top, bottom] = [Math.abs(x - box.x), Math.abs(x - box.x - box.w), Math.abs(y - box.y), Math.abs(y - box.y - box.h)];
  const beside = y > box.y - reachY && y < box.y + box.h + reachY, within = x > box.x - reachX && x < box.x + box.w + reachX;
  const edges: Edge[] = [];
  if (beside && Math.min(left, right) <= reachX) edges.push(left < right ? 'left' : 'right');
  if (within && Math.min(top, bottom) <= reachY) edges.push(top < bottom ? 'top' : 'bottom');
  if (edges.length) return edges;
  return beside && within ? 'inside' : null;
}

/** The box after a drag from where it was. It never leaves the photo, turns over or gets too small to use. */
export function dragged(from: Box, edges: readonly Edge[] | 'inside', dx: number, dy: number): Box {
  if (edges === 'inside') return { ...from, x: between(from.x + dx, 0, 1 - from.w), y: between(from.y + dy, 0, 1 - from.h) };
  let [left, right, top, bottom] = [from.x, from.x + from.w, from.y, from.y + from.h];
  if (edges.includes('left')) left = between(left + dx, 0, right - LEAST);
  if (edges.includes('right')) right = between(right + dx, left + LEAST, 1);
  if (edges.includes('top')) top = between(top + dy, 0, bottom - LEAST);
  if (edges.includes('bottom')) bottom = between(bottom + dy, top + LEAST, 1);
  return { x: left, y: top, w: right - left, h: bottom - top };
}

export const isWhole = (b: Box) => b.x < 0.002 && b.y < 0.002 && b.w > 0.996 && b.h > 0.996;
