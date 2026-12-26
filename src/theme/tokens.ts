import { Platform, type TextStyle } from 'react-native';

/** Warm is the masjid's, cool is the app's guess. Values and uses: docs/design-review/DIRECTION.md. */
export interface Palette {
  background: string; // page
  surface: string; // tiles, groups and fields
  sunken: string; // pressed rows, tracks, quiet buttons
  text: string;
  textMuted: string; // supporting text and times already past
  line: string; // decorative hairlines
  control: string; // the outline of a missing time or a field, at least 3:1
  accent: string;
  onAccent: string;
  accentSoft: string; // the field being typed into
  danger: string;
  dangerSoft: string;
  warning: string;
  warningSoft: string;
  estimate: string; // used for nothing except estimated times
  estimateSoft: string;
  band: string; // the next prayer's row
  mark: string; // the bar at the start of that row
  dock: string; // behind the number pad
  key: string;
  shade: string; // a date with saved times
  segment: string; // the chosen part of a segmented control
  scrim: string;
  // The carpet: Welcome, the top of Home, and the masjid in use.
  carpetTop: string;
  carpetBottom: string;
  onCarpet: string;
  onCarpetSoft: string;
  onCarpetEstimate: string;
  lightTop: string;
  lightBottom: string;
  onLight: string;
  // Translucent and decorative: never behind text on their own.
  glow: string;
  unlit: string;
  spill: string;
  fall: string;
  fade: string;
  window: string; // on the day line, an Adhan to its Iqama
  estimateWindow: string;
  glass: string;
  glassLine: string;
  dockShade: string;
  tabIndicator: string;
}

const light: Palette = {
  background: '#FAF7F7',
  surface: '#FFFFFF',
  sunken: '#EFE8EA',
  text: '#1D1316',
  textMuted: '#6A5A5F',
  line: '#E2D8DB',
  control: '#8B787E',
  accent: '#7A2338',
  onAccent: '#FFFFFF',
  accentSoft: '#F7E6EA',
  danger: '#B3261E',
  dangerSoft: '#FBE9E7',
  warning: '#7A4A00',
  warningSoft: '#FBF0D9',
  estimate: '#1C5F78',
  estimateSoft: '#E3F0F4',
  band: '#F4E4E8',
  mark: '#7A2338',
  dock: '#F4EFF0',
  key: '#FFFFFF',
  shade: '#E9DDE0',
  segment: '#FFFFFF',
  scrim: 'rgba(29, 12, 17, 0.45)',
  carpetTop: '#4E1423',
  carpetBottom: '#7A2338',
  onCarpet: '#FFF6F1',
  onCarpetSoft: '#FFDCCB',
  onCarpetEstimate: '#AEE1EF',
  lightTop: '#FFF6EF',
  lightBottom: '#FFD3BE',
  onLight: '#3A0F1B',
  glow: 'rgba(255, 170, 140, 0.22)',
  unlit: 'rgba(255, 225, 215, 0.13)',
  spill: 'rgba(255, 196, 170, 0.5)',
  fall: 'rgba(255, 214, 194, 0.66)',
  fade: 'rgba(255, 214, 194, 0.1)',
  window: 'rgba(255, 214, 194, 0.4)',
  estimateWindow: 'rgba(174, 225, 239, 0.16)',
  glass: 'rgba(255, 255, 255, 0.14)',
  glassLine: 'rgba(255, 255, 255, 0.28)',
  dockShade: 'rgba(50, 10, 20, 0.16)',
  tabIndicator: '#F1E4E8',
};

const dark: Palette = {
  background: '#130E10',
  surface: '#221A1D',
  sunken: '#2E2428',
  text: '#F8F1EF',
  textMuted: '#BCADB0',
  line: '#382C31',
  control: '#8E7C82',
  accent: '#FFD9CA',
  onAccent: '#3A0F1B',
  accentSoft: '#3F1D27',
  danger: '#FF9E92',
  dangerSoft: '#3F1A17',
  warning: '#F0C674',
  warningSoft: '#33280E',
  estimate: '#8FD0E4',
  estimateSoft: '#15303A',
  band: '#33191F',
  mark: '#FFD9CA',
  dock: '#1D1619',
  key: '#33282C',
  shade: '#3A2D32',
  segment: '#4A3A40',
  scrim: 'rgba(0, 0, 0, 0.6)',
  carpetTop: '#31101A',
  carpetBottom: '#5F1C2E',
  onCarpet: '#FFF6F1',
  onCarpetSoft: '#FFD9CA',
  onCarpetEstimate: '#AEE1EF',
  lightTop: '#FFF6EF',
  lightBottom: '#FFCDB6',
  onLight: '#3A0F1B',
  glow: 'rgba(255, 150, 120, 0.24)',
  unlit: 'rgba(255, 215, 205, 0.09)',
  spill: 'rgba(255, 186, 156, 0.46)',
  fall: 'rgba(255, 205, 182, 0.6)',
  fade: 'rgba(255, 205, 182, 0.07)',
  window: 'rgba(255, 205, 182, 0.36)',
  estimateWindow: 'rgba(174, 225, 239, 0.16)',
  glass: 'rgba(255, 255, 255, 0.12)',
  glassLine: 'rgba(255, 255, 255, 0.22)',
  dockShade: 'rgba(0, 0, 0, 0.5)',
  tabIndicator: '#4A3036',
};

export const palettes = { light, dark } as const;

/** 4-point grid. `edge` is the screen's side margin; `joint` separates tiles that belong together. */
export const spacing = { joint: 3, xs: 4, sm: 8, md: 12, lg: 16, edge: Platform.OS === 'android' ? 16 : 20, xl: 24, xxl: 32, xxxl: 48 } as const;

/** Only the outer corners of joined tiles are rounded: sm chips, md times and keys, lg groups, sheet. */
export const radius = { sm: 8, md: 12, lg: 16, sheet: 28, full: 999 } as const;

/** Comfortable touch height; both platforms' minimums (44 and 48) are met. */
export const touch = 48;
/** Anything pressed to act. */
export const actionHeight = Platform.OS === 'android' ? 56 : 54;

/** Reading width on tablets. */
export const maxWidth = 640;

/** Above this text size, side-by-side time columns stack instead of squeezing. */
export const stackAtFontScale = 1.35;

/** Arabic letters need more room above and below than Latin ones. */
export const arabicLeading = 1.25;

const figures = { fontVariant: ['tabular-nums'] } as const satisfies TextStyle;

/** System fonts: San Francisco and Roboto, with their own Arabic companions. */
export const type = {
  clock: { fontSize: 116, lineHeight: 118, fontWeight: '600', letterSpacing: -5.2, ...figures },
  /** The same, where a short screen would otherwise push the table out of sight. */
  clockShort: { fontSize: 96, lineHeight: 98, fontWeight: '600', letterSpacing: -4.3, ...figures },
  padTime: { fontSize: 52, lineHeight: 58, fontWeight: '600', letterSpacing: -1.5, ...figures },
  /** The day line leads with how long is left. */
  countdownLarge: { fontSize: 44, lineHeight: 51, fontWeight: '700', letterSpacing: -1.1, ...figures },
  hero: { fontSize: 42, lineHeight: 46, fontWeight: '700', letterSpacing: -1 },
  title: Platform.OS === 'android' ? { fontSize: 32, lineHeight: 40, fontWeight: '600', letterSpacing: 0 } : { fontSize: 34, lineHeight: 39, fontWeight: '700', letterSpacing: -0.7 },
  lead: { fontSize: 24, lineHeight: 30, fontWeight: '600' },
  countdown: { fontSize: 24, lineHeight: 30, fontWeight: '500', ...figures },
  heading: { fontSize: 20, lineHeight: 25, fontWeight: '700' },
  body: { fontSize: 17, lineHeight: 23, fontWeight: '400' },
  name: { fontSize: 17, lineHeight: 23, fontWeight: '500' },
  bodyStrong: { fontSize: 17, lineHeight: 23, fontWeight: '600' },
  section: { fontSize: 15, lineHeight: 20, fontWeight: '600' },
  label: { fontSize: 15, lineHeight: 20, fontWeight: '400' },
  caption: { fontSize: 13, lineHeight: 18, fontWeight: '400' },
  mark: { fontSize: 12, lineHeight: 15, fontWeight: '600' },
  key: { fontSize: 26, lineHeight: 32, fontWeight: '500' },
  field: { fontSize: 23, lineHeight: 27, fontWeight: '600', ...figures },
  time: { fontSize: 21, lineHeight: 27, fontWeight: '400', ...figures },
  timeStrong: { fontSize: 21, lineHeight: 27, fontWeight: '600', ...figures },
} as const satisfies Record<string, TextStyle>;

export type TextVariant = keyof typeof type;

export const continuous = Platform.OS === 'ios' ? ({ borderCurve: 'continuous' } as const) : {};
