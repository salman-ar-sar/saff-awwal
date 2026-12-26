import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { View } from 'react-native';

import type { AppSettings, MasjidStore } from '@/data/contract';
import { StoreProvider, useStoreQuery } from '@/hooks/store-provider';
import { LocaleProvider, useLocale } from '@/i18n';
import { AppThemeProvider } from '@/theme';

import { EmptyState } from './empty-state';
import { QueryView } from './query-view';
import { Screen } from './screen';

// Only for the moment before the saved settings can be read.
const UNREAD: AppSettings = { activeMasjidId: null, theme: 'system', timeFormat: 'system', language: 'system', homeView: 'front_row' };

/** The data was written by a newer app. Trying again cannot help. */
const isTooNew = (e: unknown) => e instanceof Error && 'code' in e && e.code === 'schema_too_new';

/**
 * Opens the store, then reads theme, time format and language before drawing anything, so the first frame is
 * already right. `onReady` lets the splash screen go.
 */
export function AppRoot({ open, onReady, children }: { open: () => Promise<MasjidStore>; onReady?: () => void; children: ReactNode }) {
  const [state, setState] = useState<MasjidStore | 'opening' | 'failed' | 'tooNew'>('opening');
  const start = useCallback(() => {
    open().then(setState, (e: unknown) => setState(isTooNew(e) ? 'tooNew' : 'failed'));
  }, [open]);
  useEffect(start, [start]);
  useEffect(() => {
    if (state === 'failed' || state === 'tooNew') onReady?.();
  }, [state, onReady]);

  if (state === 'opening') return null;
  if (state === 'tooNew') return <Fallback><UpdateNeeded /></Fallback>;
  if (state === 'failed') {
    const retry = () => {
      setState('opening');
      start();
    };
    return <CouldNotOpen retry={retry} />;
  }
  return (
    <StoreProvider store={state}>
      <WithSettings onReady={onReady}>{children}</WithSettings>
    </StoreProvider>
  );
}

function WithSettings({ onReady, children }: { onReady?: () => void; children: ReactNode }) {
  const query = useStoreQuery('settings', (s) => s.settings());
  useEffect(() => {
    if (query.status !== 'loading') onReady?.();
  }, [query.status, onReady]);
  if (query.status === 'loading') return null;
  if (query.status === 'error') return <CouldNotOpen retry={query.retry} />;
  return (
    <AppThemeProvider preference={query.data.theme}>
      <LocaleProvider settings={query.data}>{children}</LocaleProvider>
    </AppThemeProvider>
  );
}

function CouldNotOpen({ retry }: { retry: () => void }) {
  return <Fallback><QueryView query={{ status: 'error', retry }}>{() => null}</QueryView></Fallback>;
}

function UpdateNeeded() {
  const { t } = useLocale();
  return <EmptyState title={t('error.tooNew.title')} body={t('error.tooNew.body')} />;
}

function Fallback({ children }: { children: ReactNode }) {
  return (
    <AppThemeProvider preference="system">
      <LocaleProvider settings={UNREAD}>
        <View style={{ flex: 1 }}>
          <Screen headerless>{children}</Screen>
        </View>
      </LocaleProvider>
    </AppThemeProvider>
  );
}
