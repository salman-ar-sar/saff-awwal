import { litPlaces, PLACES } from './saff-row';

test.each([
  // 20 minutes from Adhan to Iqama, as in the mockup: 8 minutes gone lights 9 places.
  [8, 20, 9], [0, 20, 1], [1, 20, 1], [2, 20, 3], [19, 20, 21], [20, 20, 21], [25, 20, 21],
  // A five-minute Maghrib still starts from the middle.
  [0, 5, 1], [1, 5, 5], [4, 5, 17],
  // Before the Adhan, or with no time between them, nothing is lit.
  [-1, 20, 0], [5, 0, 0], [5, NaN, 0],
])('%s minutes into %s lights %s places', (elapsed, gap, lit) => {
  expect(litPlaces(elapsed, gap)).toBe(lit);
});

test('the number lit is always odd and never shrinks as the Iqama nears', () => {
  let before = 0;
  for (let elapsed = 0; elapsed <= 45; elapsed++) {
    const lit = litPlaces(elapsed, 45);
    expect(lit % 2).toBe(1);
    expect(lit).toBeGreaterThanOrEqual(before);
    before = lit;
  }
  expect(before).toBe(PLACES);
});

// React Native draws nothing at all, silently, for a gradient it cannot read.
test('every gradient is one React Native can read', () => {
  const read = jest.requireActual('react-native/Libraries/StyleSheet/processBackgroundImage').default as (css: string) => unknown[];
  expect(read('radial-gradient(90% 46% at 50% 86%, rgba(255, 170, 140, 0.22), transparent 70%), linear-gradient(#4E1423, #7A2338)')).toHaveLength(2);
  expect(read('linear-gradient(90deg, #FFD3BE, #FFF6EF 22%, #FFF6EF 78%, #FFD3BE)')).toHaveLength(1);
  expect(read('linear-gradient(rgba(255, 214, 194, 0.66), rgba(255, 214, 194, 0.1))')).toHaveLength(1);
  expect(read('linear-gradient(transparent, #7A2338 26%)')).toHaveLength(1);
});
