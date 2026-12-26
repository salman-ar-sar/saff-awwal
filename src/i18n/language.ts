import { reloadAppAsync } from 'expo';
import { getLocales } from 'expo-localization';
import { I18nManager } from 'react-native';

import type { AppSettings } from '@/data/contract';

import type { Language } from './types';

export function resolveLanguage(setting: AppSettings['language']): Language {
  if (setting !== 'system') return setting;
  return getLocales()[0]?.languageCode === 'ar' ? 'ar' : 'en';
}

export const isRtl = (language: Language) => language === 'ar';

/** Native layout direction is read once at launch, so this takes effect after a restart. */
export function setNextLaunchDirection(language: Language) {
  I18nManager.allowRTL(isRtl(language));
  I18nManager.forceRTL(isRtl(language));
}

export const restartApp = () => reloadAppAsync('Language changed');
