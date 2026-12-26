import { render, screen } from '@testing-library/react-native';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Platform } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { bundledSounds } from '@/alerts/sounds';
import type { AppSettings } from '@/data/contract';
import { LocaleProvider } from '@/i18n';
import { AppThemeProvider } from '@/theme';

import { CreditsScreen } from './credits-screen';
import { MIT_TEXT, ML_KIT, SOFTWARE } from './packages';

jest.mock('expo-localization', () => jest.requireActual('../testing').localizationMock());

const settings: AppSettings = { activeMasjidId: null, theme: 'system', timeFormat: 'system', language: 'en', homeView: 'front_row' };
const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, right: 0, bottom: 0, left: 0 } };
const show = (sounds = bundledSounds) => render(
  <SafeAreaProvider initialMetrics={metrics}>
    <AppThemeProvider preference="light"><LocaleProvider settings={settings}><CreditsScreen sounds={sounds} /></LocaleProvider></AppThemeProvider>
  </SafeAreaProvider>,
);

test('every approved sound is credited with its source and licence, and no other', async () => {
  const good = { file: 'adhan.wav', title: 'A reciter', source: 'https://example.org/a', licence: 'CC BY 4.0', durationMs: 9000, approved: true };
  const sounds = { ...bundledSounds, adhan: good, adhanFajr: { ...good, title: 'Not approved', approved: false } };
  await show(sounds);
  for (const s of Object.values(sounds).filter((x) => x.approved)) {
    expect(screen.getByText(s.title!)).toBeOnTheScreen();
    expect(screen.getByText(`Source: ${s.source}`)).toBeOnTheScreen();
    expect(screen.getByText(`Licence: ${s.licence}`)).toBeOnTheScreen();
  }
  expect(screen.queryByText('Not approved')).not.toBeOnTheScreen();
  expect(screen.queryByText(/^There is no Adhan recording/)).not.toBeOnTheScreen();
});

test('the town list, the magnetic model and the software are credited', async () => {
  await show();
  expect(screen.getByText(/GeoNames .*CC BY 4\.0/)).toBeOnTheScreen();
  expect(screen.getByText(/^Made from Thuluth artwork by Ba Alawi Masters Heritage Trust .*CC BY 4\.0/)).toBeOnTheScreen();
  expect(screen.getByText(/^World Magnetic Model 2025, NOAA/)).toBeOnTheScreen();
  expect(screen.getByText(/^There is no Adhan recording/)).toBeOnTheScreen();
  for (const p of SOFTWARE) expect(screen.getByText(p.name)).toBeOnTheScreen();
});

test('on Android, the text reader is credited with its terms', async () => {
  await show();
  expect(screen.queryByText(ML_KIT.name)).not.toBeOnTheScreen();
  jest.replaceProperty(Platform, 'OS', 'android');
  await show();
  expect(screen.getByText(ML_KIT.name)).toBeOnTheScreen();
  expect(screen.getByText(`Licence: ${ML_KIT.terms}`)).toBeOnTheScreen();
  jest.restoreAllMocks();
});

const flat = (text: string) => text.replace(/\s+/g, ' ').trim();
test.each(SOFTWARE.filter((p) => p.licence === 'MIT'))('$name is credited as its own licence asks', ({ name, licence, copyright }) => {
  const folder = join(__dirname, '../../../node_modules', name);
  expect(JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8')).license).toBe(licence);
  const file = ['LICENSE', 'LICENSE.md'].map((f) => join(folder, f)).find((f) => existsSync(f))!;
  const text = flat(readFileSync(file, 'utf8'));
  expect(text).toContain(copyright);
  expect(text).toContain(flat(MIT_TEXT));
});
