import { usePathname } from 'expo-router';
import { NativeTabs } from 'expo-router/native-tabs';

import { ICONS } from '@/components/icon';
import { useStoreQuery } from '@/hooks/store-provider';
import { useLocale } from '@/i18n';
import { useColors } from '@/theme';

/** The system's own tab bar. A screen in a tab lays out its own edges: see `tab` in components/screen. */
export default function TabsLayout() {
  const { t, rtl } = useLocale();
  const colors = useColors();
  const pathname = usePathname();
  const masjids = useStoreQuery('masjids', (s) => s.listMasjids());
  // Welcome has one thing to do. Anywhere else the bar stays, so a link opened early is never a dead end.
  const welcome = pathname === '/' && masjids.data?.length === 0;
  const tabs = [
    { name: 'index', label: t('home.title'), icon: ICONS.today },
    { name: 'dates', label: t('history.title'), icon: ICONS.dates },
    { name: 'qibla', label: t('qibla.title'), icon: ICONS.locate },
    { name: 'settings', label: t('settings.title'), icon: ICONS.settings },
  ];
  return (
    <NativeTabs
      hidden={welcome}
      tintColor={colors.accent}
      iconColor={{ default: colors.textMuted, selected: colors.accent }}
      labelStyle={{ default: { color: colors.textMuted }, selected: { color: process.env.EXPO_OS === 'android' ? colors.text : colors.accent } }}
      // iOS 26 draws its own bar and ignores both. Before it, a clear bar let the page show through the names.
      backgroundColor={colors.dock}
      disableTransparentOnScrollEdge
      indicatorColor={process.env.EXPO_OS === 'android' ? colors.accentSoft : colors.tabIndicator}
      rippleColor={`${colors.accent}1F`}
      labelVisibilityMode="labeled"
      // The iOS bar follows the phone's language, not the one chosen in the app, unless it is told.
      unstable_nativeProps={process.env.EXPO_OS === 'ios' ? { direction: rtl ? 'rtl' : 'ltr' } : undefined}
    >
      {tabs.map(({ name, label, icon }) => (
        <NativeTabs.Trigger key={name} name={name} disableAutomaticContentInsets={process.env.EXPO_OS === 'ios' || welcome}>
          <NativeTabs.Trigger.Icon src={icon} renderingMode="template" />
          <NativeTabs.Trigger.Label>{label}</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
      ))}
    </NativeTabs>
  );
}
