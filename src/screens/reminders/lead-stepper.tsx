import { View } from 'react-native';

import { AppText } from '@/components/app-text';
import { Card } from '@/components/card';
import { Segmented } from '@/components/segmented';
import { Touch } from '@/components/touch';
import { useAnnounce } from '@/hooks/use-announce';
import { useLocale } from '@/i18n';
import { radius, spacing, touch, useColors } from '@/theme';

const MOST = 30;
const QUICK = ['5', '10', '15', '20', '30'] as const;

/** 0 to 30, one minute at a time, with the usual ones a tap away. */
export function LeadStepper({ value, onChange }: { value: number; onChange: (minutes: number) => void }) {
  const { t } = useLocale();
  const said = value > 0 ? t('reminders.lead', { count: value }) : t('reminders.lead.none');
  useAnnounce(said);
  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
        <Step sign="−" label={t('reminders.lead.less')} disabled={value <= 0} onPress={() => onChange(value - 1)} />
        <AppText variant="bodyStrong" accessibilityLiveRegion="polite" style={{ flex: 1, textAlign: 'center' }}>{said}</AppText>
        <Step sign="+" label={t('reminders.lead.more')} disabled={value >= MOST} onPress={() => onChange(value + 1)} />
      </View>
      <Segmented
        label={t('reminders.lead.quick')} value={QUICK.find((q) => Number(q) === value) ?? null}
        choices={QUICK.map((q) => ({ value: q, label: q }))} onChange={(q) => onChange(Number(q))}
      />
    </Card>
  );
}

function Step({ sign, label, disabled, onPress }: { sign: string; label: string; disabled: boolean; onPress: () => void }) {
  const colors = useColors();
  return (
    <Touch
      accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
      frame={{ width: touch, height: touch, borderRadius: radius.full, backgroundColor: colors.sunken, opacity: disabled ? 0.5 : 1 }}
      style={{ alignItems: 'center', justifyContent: 'center' }} pressed={{ opacity: 0.7 }}
    >
      <AppText variant="heading" accessibilityRole="none" maxFontSizeMultiplier={1.35}>{sign}</AppText>
    </Touch>
  );
}
