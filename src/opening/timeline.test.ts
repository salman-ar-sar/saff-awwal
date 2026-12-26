import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { ART } from './art.generated';
import { LEAD, MARK, holdUntil, placeArt, TIMELINE } from './timeline';

/** The mark's cream at this strength over the carpet, as one solid colour. */
const onCarpet = (a: number) => `#${([[255, 78], [243, 20], [234, 35]] as const).map(([on, under]) => Math.round(on * a + under * (1 - a)).toString(16)).join('')}`.toUpperCase();
const root = join(__dirname, '../..');

test('the first frame is the splash screen: same shapes, same size', () => {
  const icons = readFileSync(join(root, 'scripts/build-icons.mjs'), 'utf8');
  const { bar, place } = MARK;
  expect(icons).toContain(`<rect x="${bar.x}" y="${bar.y}" width="${bar.width}" height="${bar.height}" rx="${bar.radius}"/>`);
  for (const row of [place.front, place.behind]) {
    expect(icons).toContain(`<rect x="\${${bar.x} + i * ${place.step}}" y="${row.y}" width="${place.width}" height="${row.height}" rx="${place.radius}" fill="${onCarpet(row.opacity)}"/>`);
  }
  const plugins: unknown[] = JSON.parse(readFileSync(join(root, 'app.json'), 'utf8')).expo.plugins;
  const splash = plugins.find((p): p is [string, { imageWidth: number; backgroundColor: string }] => Array.isArray(p) && p[0] === 'expo-splash-screen')!;
  expect(splash[1]).toMatchObject({ imageWidth: MARK.points, backgroundColor: '#4E1423' });
});

test('the picture is two halves, as many pixels to a point as it says', () => {
  const png = readFileSync(join(root, 'assets/opening.png'));
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([ART.width * 2 * ART.pixels, ART.height * ART.pixels]);
});

test.each([[320, 568], [360, 640], [390, 844], [430, 932], [820, 1180], [844, 390]])('the whole sentence fits a %i by %i screen, centred', (width, height) => {
  const { scale, x, y } = placeArt(width, height);
  expect(scale).toBeGreaterThan(0.3);
  expect(x).toBeGreaterThan(15.99);
  expect(y).toBeGreaterThan(54.99);
  expect(x * 2 + ART.width * scale).toBeCloseTo(width);
  expect(y * 2 + ART.height * scale).toBeCloseTo(height);
});

test('it is over within five seconds, sooner with Reduce Motion', () => {
  expect(LEAD.ms + holdUntil(false) + TIMELINE.fadeFor).toBeLessThanOrEqual(5000);
  expect(holdUntil(true)).toBeLessThan(holdUntil(false));
});
