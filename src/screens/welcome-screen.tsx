import { router } from 'expo-router';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Carpet } from '@/components/carpet';
import { WelcomeSaff } from '@/components/saff-row';
import { useSideInsets } from '@/components/screen';
import { useLocale } from '@/i18n';
import { translator } from '@/i18n/translate';
import { spacing, useColors } from '@/theme';

/** An empty front row filling with light, and one thing to do, unless they are moving from another phone. */
export function WelcomeScreen() {
  const { t, language } = useLocale();
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const side = useSideInsets(spacing.xl);
  return (
    <Carpet style={{ flex: 1 }}>
      <ScrollView
        style={{ backgroundColor: 'transparent' }}
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={{ flexGrow: 1, justifyContent: 'flex-end', paddingBottom: insets.bottom + spacing.xl }}
      >
        <View style={{ position: 'absolute', top: insets.top + 36, start: 0, end: 0 }}><WelcomeSaff /></View>
        {/* The words may cover the rows further back, never the lit one. */}
        <View style={{ ...side, paddingTop: insets.top + 36 + 84 + spacing.xl, width: '100%', maxWidth: 560, alignSelf: 'center', gap: spacing.xl }}>
          <View style={{ gap: spacing.sm }}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: spacing.md }}>
              <AppText variant="heading" accessibilityRole="none" tone="onCarpetSoft">{t('app.name')}</AppText>
              {language !== 'ar' && <AppText variant="heading" arabic accessible={false} accessibilityRole="none" tone="onCarpetSoft">{translator('ar')('app.name')}</AppText>}
            </View>
            <AppText variant="hero" tone="onCarpet">{t('welcome.title')}</AppText>
            <AppText tone="onCarpet" style={{ paddingTop: spacing.xs }}>{t('welcome.body')}</AppText>
          </View>
          <View style={{ gap: spacing.md }}>
            <Button variant="light" title={t('welcome.action')} onPress={() => router.push('/masjid/new')} style={{ boxShadow: `0 10px 30px ${colors.dockShade}` }} />
            <Button variant="glass" title={t('backup.restore')} onPress={() => router.push('/backup')} />
          </View>
        </View>
      </ScrollView>
    </Carpet>
  );
}
