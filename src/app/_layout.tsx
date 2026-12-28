import { DarkTheme, DefaultTheme, SplashScreen, Stack, ThemeProvider, usePathname } from 'expo-router';
import { setOptions as setSplashOptions } from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import { Platform } from 'react-native';

import { useAlertTaps } from '@/alerts/taps';
import { AppRoot } from '@/components/app-root';
import { openAppStore } from '@/data/app';
import { useLocale } from '@/i18n';
import { AppOpening } from '@/opening';
import { openingPlayed, shouldPlayOpening, whenReminderTapped } from '@/opening/once-a-day';
import { SPLASH_FADE_MS } from '@/opening/timeline';
import { useRemindersRunning } from '@/services/reminders-hook';
import { useAppTheme } from '@/theme';

/** The tabs sit under any screen opened by a link or restored after a restart, so there is always a way back. */
export const unstable_settings = { anchor: '(tabs)' };

SplashScreen.preventAutoHideAsync();
const hideSplash = () => SplashScreen.hide();

export default function RootLayout() {
  const [opening, setOpening] = useState(shouldPlayOpening);
  const [appReady, setAppReady] = useState(false);
  const ready = useCallback(() => setAppReady(true), []);
  const shown = useCallback(() => {
    openingPlayed();
    setSplashOptions({ duration: SPLASH_FADE_MS }); // Android's usual 400 would hide the first movement
    hideSplash();
  }, []);
  const done = useCallback(() => setOpening(false), []);
  useEffect(() => (opening ? whenReminderTapped(done) : undefined), [opening, done]);
  useEffect(() => {
    if (!appReady || opening) return;
    // Ready means rendered, not yet on the glass: hidden at once, the splash screen gave way to a black flash on iPhone.
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(hideSplash);
    });
    return () => cancelAnimationFrame(frame);
  }, [appReady, opening]);
  return (
    <>
      <AppRoot open={openAppStore} onReady={ready}>
        <Navigation />
      </AppRoot>
      {opening && <AppOpening appReady={appReady} onShown={shown} onDone={done} />}
    </>
  );
}

/** iOS carries the title in large type in the page itself (see PageTitle); Android in the bar, beside the arrow. */
const large = (title: string) => ({ title, ...(Platform.OS !== 'android' && { headerTitle: '' }) });

function Navigation() {
  useRemindersRunning();
  useAlertTaps();
  const { scheme, colors } = useAppTheme();
  const { t } = useLocale();
  const onCarpet = usePathname() === '/'; // Welcome and Home run under the status bar
  const statusBar = onCarpet || scheme === 'dark' ? 'light' : 'dark';
  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  const theme = {
    ...base,
    colors: { ...base.colors, primary: colors.accent, background: colors.background, card: colors.background, text: colors.text, border: colors.line },
  };
  return (
    <ThemeProvider value={theme}>
      <StatusBar style={statusBar} />
      <Stack
        screenOptions={{
          // iOS asks the screen itself. StatusBar alone left the last screen's colour behind, black on the carpet.
          ...(Platform.OS === 'ios' && { statusBarStyle: statusBar }),
          // iOS 26 lets content run under the header by default, which hid the first field of a form.
          headerTransparent: false,
          headerStyle: { backgroundColor: colors.background },
          headerShadowVisible: false,
          ...(Platform.OS === 'android' && { headerTitleStyle: { fontSize: 22, fontWeight: '500' as const } }),
          headerBackButtonDisplayMode: 'minimal',
          headerBackTitle: t('action.back'),
        }}
      >
        {/* Hidden here, but the back button on the next screen reads this title aloud. */}
        <Stack.Screen name="(tabs)" options={{ headerShown: false, title: t('home.title') }} />
        <Stack.Screen name="masjids" options={large(t('masjids.title'))} />
        <Stack.Screen name="backup" options={large(t('backup.title'))} />
        <Stack.Screen name="reminders/index" options={large(t('reminders.title'))} />
        <Stack.Screen name="reminders/check" options={large(t('reminders.check'))} />
        <Stack.Screen name="credits" options={large(t('credits.title'))} />
        <Stack.Screen name="masjid/new" options={large(t('masjid.add.title'))} />
        <Stack.Screen name="masjid/[id]/edit" options={large(t('masjid.edit.title'))} />
        <Stack.Screen name="masjid/[id]/first-times" options={large(t('first.title'))} />
        <Stack.Screen name="masjid/[id]/calculate" options={large(t('calc.title'))} />
        <Stack.Screen name="masjid/[id]/scan" options={large(t('scan.title'))} />
        <Stack.Screen name="masjid/[id]/monthly" options={large(t('monthly.title'))} />
        <Stack.Screen name="masjid/[id]/history" options={large(t('history.title'))} />
        <Stack.Screen name="masjid/[id]/estimates" options={large(t('estimates.title'))} />
        <Stack.Screen name="masjid/[id]/hijri" options={large(t('hijri.title'))} />
        <Stack.Screen name="ramadan" options={large(t('ramadan.title'))} />
        <Stack.Screen name="masjid/[id]/ramadan" options={large(t('ramadan.settings'))} />
        <Stack.Screen name="masjid/[id]/iqama" options={large(t('iqama.title'))} />
        <Stack.Screen name="masjid/[id]/day" options={{ title: '' }} />
        <Stack.Screen name="masjid/[id]/change" options={{ title: t('change.day') }} />
        <Stack.Screen name="masjid/[id]/timetable" options={{ title: t('editor.title') }} />
      </Stack>
    </ThemeProvider>
  );
}
