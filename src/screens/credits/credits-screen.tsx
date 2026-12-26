import { Platform, View } from 'react-native';

import { bundledSounds, type BundledSound } from '@/alerts/sounds';
import { AppText } from '@/components/app-text';
import { Card } from '@/components/card';
import { Screen } from '@/components/screen';
import { CITY_LIST_ATTRIBUTION } from '@/core/place/attribution';
import { useLocale } from '@/i18n';
import { Section } from '@/screens/estimates/section';
import { spacing } from '@/theme';

import { BSD_TEXT, LETTERING, MAGNETIC_MODEL, ML_KIT, MIT_TEXT, SOFTWARE } from './packages';

/** Only approved sounds are built into the app. */
export const creditedSounds = (all: Record<string, BundledSound>) => Object.values(all).filter((s) => s.approved && s.file);

export function CreditsScreen({ sounds = bundledSounds }: { sounds?: Record<string, BundledSound> }) {
  const { t } = useLocale();
  return (
    <Screen title={t('credits.title')}>
      <Section title={t('credits.sounds')}>
        <Card divided>
          {creditedSounds(sounds).map((s) => (
            <Credit key={s.file} title={s.title ?? s.file!} lines={[t('credits.source', { text: s.source ?? '' }), t('credits.licence', { text: s.licence ?? '' })]} />
          ))}
        </Card>
        {!sounds.adhan?.approved && <AppText variant="label" tone="muted">{t('credits.adhan')}</AppText>}
      </Section>
      <Section title={t('credits.lettering')}>
        <Card><Credit title={LETTERING.title} lines={[LETTERING.credit]} /></Card>
      </Section>
      <Section title={t('credits.data')}>
        <Card divided>
          <Credit title={t('credits.cities')} lines={[CITY_LIST_ATTRIBUTION]} />
          <Credit title={t('credits.magnetic')} lines={[MAGNETIC_MODEL]} />
        </Card>
      </Section>
      <Section title={t('credits.software')} body={t('credits.software.body')}>
        <Card divided>
          {SOFTWARE.map((p) => <Credit key={p.name} title={p.name} lines={[p.copyright, p.licence]} />)}
        </Card>
      </Section>
      {Platform.OS === 'android' && (
        <Section title={t('credits.reader')}>
          <Card><Credit title={ML_KIT.name} lines={[ML_KIT.owner, t('credits.licence', { text: ML_KIT.terms })]} /></Card>
        </Section>
      )}
      <Section title={t('credits.mit')}>
        <AppText variant="caption" tone="muted" selectable style={{ writingDirection: 'ltr' }}>{MIT_TEXT}</AppText>
      </Section>
      <Section title={t('credits.bsd')}>
        <AppText variant="caption" tone="muted" selectable style={{ writingDirection: 'ltr' }}>{BSD_TEXT}</AppText>
      </Section>
    </Screen>
  );
}

function Credit({ title, lines }: { title: string; lines: (string | null)[] }) {
  return (
    <View style={{ gap: 2, paddingHorizontal: spacing.lg, paddingVertical: spacing.md }}>
      <AppText variant="bodyStrong">{title}</AppText>
      {lines.filter(Boolean).map((line) => <AppText key={line} variant="label" tone="muted" selectable>{line}</AppText>)}
    </View>
  );
}
