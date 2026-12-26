import { ART } from './art.generated';

/** The launch mark, in the units of assets/splash-icon.png (1024 across). Drawn by scripts/build-icons.mjs; a test compares them. */
export const MARK = {
  points: 160, // the picture's width on screen, from app.json
  bar: { x: 252, y: 350, width: 520, height: 66, radius: 20 },
  place: { step: 106, width: 96, radius: 12, front: { y: 434, height: 176, opacity: 0.6 }, behind: { y: 628, height: 84, opacity: 0.24 } },
} as const;

export const SPLASH_FADE_MS = 150;

/**
 * Android takes its splash screen away in its own time and does not say when: it can even come back over the first
 * frames before it fades. They look the same, so nothing moves until this long AND this many frames have passed.
 * Counting frames gives a slow phone longer.
 */
export const LEAD = { ms: 300, frames: 18 } as const;

/** Milliseconds from the end of the lead. The front row fills from the right, its light spreads, and the pen writes. */
export const TIMELINE = {
  fillAt: 0, fillStep: 85, fillFor: 220,
  spreadAt: 530, spreadFor: 420,
  writeAt: 770, writeFor: 2600,
  holdFor: 800,
  fadeFor: 350,
  skipFor: 180,
  /** With Reduce Motion the mark changes to the finished sentence with one fade. */
  stillAt: 0, stillFor: 450, stillHoldFor: 1700,
} as const;

export const holdUntil = (still: boolean) => {
  const t = TIMELINE;
  return still ? t.stillAt + t.stillFor + t.stillHoldFor : t.writeAt + t.writeFor + t.holdFor;
};

/** Where the sentence sits: centred, clear of the edges, and no larger than suits a phone held in the hand. */
export function placeArt(width: number, height: number) {
  const scale = Math.min((width - 32) / ART.width, (height - 110) / ART.height, 1.4);
  return { scale, x: (width - ART.width * scale) / 2, y: (height - ART.height * scale) / 2 };
}
