import { palettes, type, type Palette } from './tokens';

type Rgb = [number, number, number];
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
function luminance(color: Rgb) {
  const [r, g, b] = color.map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: Rgb, b: Rgb) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}
/** A translucent colour laid over a solid one. */
function over(rgba: string, base: string): Rgb {
  const [r, g, b, alpha] = rgba.match(/[\d.]+/g)!.map(Number) as [number, number, number, number];
  return rgb(base).map((c, i) => [r, g, b][i]! * alpha + c * (1 - alpha)) as Rgb;
}

const pairs = (fg: keyof Palette, ...bgs: (keyof Palette)[]) => bgs.map((bg) => [fg, bg] as const);
const textPairs = [
  ...pairs('text', 'background', 'surface', 'sunken', 'band', 'accentSoft', 'dock', 'key', 'shade', 'segment', 'warningSoft', 'dangerSoft', 'estimateSoft'),
  ...pairs('textMuted', 'background', 'surface', 'sunken', 'dock', 'band'),
  ...pairs('accent', 'background', 'surface', 'sunken', 'accentSoft', 'dock', 'tabIndicator'),
  ...pairs('onAccent', 'accent'),
  ...pairs('estimate', 'background', 'surface', 'estimateSoft', 'band', 'dock'),
  ...pairs('warning', 'background', 'surface', 'warningSoft', 'dock'),
  ...pairs('danger', 'background', 'surface', 'dangerSoft', 'dock'),
  ...pairs('onCarpet', 'carpetTop', 'carpetBottom'),
  ...pairs('onCarpetSoft', 'carpetTop', 'carpetBottom'),
  ...pairs('onCarpetEstimate', 'carpetTop', 'carpetBottom'),
  ...pairs('onLight', 'lightTop', 'lightBottom'),
];

describe.each(['light', 'dark'] as const)('%s palette', (scheme) => {
  const p = palettes[scheme];
  test.each(textPairs)('%s on %s reads at 4.5:1 or better', (fg, bg) => {
    expect(contrast(rgb(p[fg]), rgb(p[bg]))).toBeGreaterThanOrEqual(4.5);
  });
  // The glow lightens the lower end of the carpet, and the glass button lightens the top. Worst cases.
  test.each([['onCarpet', 'glow'], ['onCarpetSoft', 'glow'], ['onCarpet', 'glass'], ['onCarpetEstimate', 'glow'], ['onCarpetSoft', 'unlit']] as const)(
    '%s still reads where the carpet has %s over it', (fg, wash) => {
      expect(contrast(rgb(p[fg]), over(p[wash], p.carpetBottom))).toBeGreaterThanOrEqual(4.5);
    });
  test('control outlines stand out at 3:1', () => {
    expect(contrast(rgb(p.control), rgb(p.surface))).toBeGreaterThanOrEqual(3);
    expect(contrast(rgb(p.control), rgb(p.background))).toBeGreaterThanOrEqual(3);
  });
});

test('no text style goes below 12 points', () => {
  for (const style of Object.values(type)) expect(style.fontSize).toBeGreaterThanOrEqual(12);
});
