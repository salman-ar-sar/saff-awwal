import { router } from 'expo-router';
import { useState } from 'react';
import { Platform, View } from 'react-native';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Chevron } from '@/components/chevron';
import { ChoiceList } from '@/components/choice-list';
import { showFailure } from '@/components/dialogs';
import { Sheet } from '@/components/sheet';
import { Touch } from '@/components/touch';
import type { Masjid } from '@/data/contract';
import { useStore } from '@/hooks/store-provider';
import { useMasjidName } from '@/hooks/use-masjid-name';
import { useLocale } from '@/i18n';
import { radius, spacing, touch, useColors } from '@/theme';

/** Whose times these are, and a way to change masjid. Sits on the carpet in both views. */
export function HomeHeader({ masjids }: { masjids: [Masjid, ...Masjid[]] }) {
  const { t, list } = useLocale();
  const colors = useColors();
  const store = useStore();
  const [open, setOpen] = useState(false);
  const active = masjids[0]; // the store lists the active masjid first
  const display = useMasjidName();
  const change = async (id: string) => {
    try {
      await store.setActive(id);
      setOpen(false);
    } catch {
      showFailure(t, 'action');
    }
  };
  return (
    <View style={{ alignItems: 'flex-start', justifyContent: 'center', minHeight: Platform.OS === 'android' ? 56 : 52 }}>
      <Touch
        accessibilityRole="button"
        accessibilityLabel={list([display(active), t('home.switch')])}
        accessibilityHint={t('home.switch.hint')}
        onPress={() => setOpen(true)}
        ink="onCarpet"
        frame={{ borderRadius: radius.md }}
        style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: touch }}
        pressed={{ opacity: 0.6 }}
      >
        <AppText variant="bodyStrong" tone="onCarpet" numberOfLines={2} style={{ flexShrink: 1 }}>{display(active)}</AppText>
        <View style={{ paddingBottom: 4 }}><Chevron direction="down" color={colors.onCarpet} /></View>
      </Touch>
      <Sheet visible={open} title={t('home.switch')} onClose={() => setOpen(false)}>
        <ChoiceList
          label={t('home.switch')}
          choices={masjids.map((m) => ({ value: m.id, label: display(m), detail: m.city }))}
          value={active.id}
          onChange={change}
        />
        <Button
          variant="secondary"
          title={t('home.manage')}
          onPress={() => {
            setOpen(false);
            router.push('/masjids');
          }}
        />
      </Sheet>
    </View>
  );
}
