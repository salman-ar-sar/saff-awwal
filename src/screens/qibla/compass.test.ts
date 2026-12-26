import { compassPoint, headingFromYaw, isFacing, litInRow, ROW } from './compass';

test('eight compass points, the last sector being north again', () => {
  expect([0, 22, 23, 119, 180, 270, 337, 338, 359.9].map(compassPoint)).toEqual([0, 0, 1, 3, 4, 6, 7, 0, 0]);
});

test('facing starts within 3 degrees and ends past 4', () => {
  expect([isFacing(3, false), isFacing(-3, false), isFacing(3.5, false), isFacing(3.5, true), isFacing(-4.1, true)]).toEqual([true, true, false, true, false]);
});

test('the row fills evenly from the middle and is full only when facing', () => {
  for (let need = -180; need <= 180; need++) {
    expect(litInRow(need, false) % 2).toBe(1);
    expect(litInRow(need, false)).toBeLessThan(ROW);
  }
  expect(litInRow(4, true)).toBe(ROW);
});

test('yaw grows anticlockwise; at zero the top of an iPhone points west and of an Android phone north', () => {
  const quarter = Math.PI / 2;
  expect(headingFromYaw(0, 0, true)).toBeCloseTo(270);
  expect(headingFromYaw(-quarter, 0, true)).toBeCloseTo(0); // a quarter turn clockwise from west
  expect(headingFromYaw(0, 0, false)).toBeCloseTo(0);
  expect(headingFromYaw(-quarter, 0, false)).toBeCloseTo(90);
  expect(headingFromYaw(-quarter, 90, false)).toBeCloseTo(180);
});
