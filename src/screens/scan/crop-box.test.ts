import { dragged, edgesAt, isWhole, WHOLE } from './crop-box';

const box = { x: 0.2, y: 0.2, w: 0.6, h: 0.4 };
const at = (x: number, y: number) => edgesAt(box, x, y, 0.05, 0.05);

test('a finger takes a corner, a side or the whole box', () => {
  expect(at(0.21, 0.19)).toEqual(['left', 'top']);
  expect(at(0.82, 0.62)).toEqual(['right', 'bottom']);
  expect(at(0.5, 0.58)).toEqual(['bottom']);
  expect(at(0.5, 0.4)).toBe('inside');
  expect(at(0.5, 0.9)).toBeNull();
});

test('the box stays on the photo and never turns over', () => {
  expect(dragged(box, ['left', 'top'], -1, -1)).toMatchObject({ x: 0, y: 0 });
  const small = dragged(box, ['right', 'bottom'], -1, -1);
  expect([small.x, small.y]).toEqual([0.2, 0.2]);
  expect(small.w).toBeCloseTo(0.08);
  expect(small.h).toBeCloseTo(0.08);
  const moved = dragged(box, 'inside', 1, -1);
  expect(moved.x).toBeCloseTo(0.4);
  expect(moved).toMatchObject({ y: 0, w: 0.6, h: 0.4 });
  expect(isWhole(WHOLE)).toBe(true);
  expect(isWhole(box)).toBe(false);
});
