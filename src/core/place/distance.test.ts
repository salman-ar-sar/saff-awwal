/// <reference types="jest" />
import { distanceKm } from './distance';

const point = (latitude: number, longitude: number) => ({ latitude, longitude });

it.each([
  ['the same spot', point(11.598, 75.581), point(11.598, 75.581), 0],
  ['across a town', point(11.598, 75.581), point(11.6011, 75.5873), 0.77],
  ['London to Paris', point(51.5074, -0.1278), point(48.8566, 2.3522), 343.6],
  ['over the date line', point(0, 179.5), point(0, -179.5), 111.2],
  ['the far side of the world', point(0, 0), point(0, 180), 20015],
])('%s', (_name, a, b, km) => {
  expect(Math.abs(distanceKm(a, b) - km)).toBeLessThan(Math.max(0.01, km * 0.002));
  expect(distanceKm(b, a)).toBeCloseTo(distanceKm(a, b), 9);
});
