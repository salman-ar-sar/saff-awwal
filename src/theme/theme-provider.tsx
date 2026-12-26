import { createContext, use, useEffect, useMemo, type ReactNode } from 'react';
import { Appearance, useColorScheme } from 'react-native';

import type { AppSettings } from '@/data/contract';

import { palettes, type Palette } from './tokens';

interface Theme {
  scheme: 'light' | 'dark';
  colors: Palette;
}

const ThemeContext = createContext<Theme>({ scheme: 'light', colors: palettes.light });

export function AppThemeProvider({ preference, children }: { preference: AppSettings['theme']; children: ReactNode }) {
  const device = useColorScheme();
  // Alerts, keyboards and the status bar follow the same choice.
  useEffect(() => Appearance.setColorScheme(preference === 'system' ? 'auto' : preference), [preference]);
  const scheme = preference === 'system' ? (device === 'dark' ? 'dark' : 'light') : preference;
  const value = useMemo(() => ({ scheme, colors: palettes[scheme] }), [scheme]);
  return <ThemeContext value={value}>{children}</ThemeContext>;
}

export const useAppTheme = () => use(ThemeContext);
export const useColors = () => use(ThemeContext).colors;
