import type { ReactNode } from 'react';
import { View } from 'react-native';

import type { ServiceDate } from '@/core/types';
import { zone } from '@/core/zone';
import { useLocale } from '@/i18n';
import { radius, spacing, touch, useColors } from '@/theme';

import { AppText } from './app-text';
import { Chevron } from './chevron';
import { IconButton } from './icon-button';
import { Touch } from './touch';

/** The date a screen is about, with a step to either side and a calendar behind it. What the date is like goes below it. */
export function DateBar({ date, onDate, onOpen, children }: { date: ServiceDate; onDate: (date: ServiceDate) => void; onOpen: () => void; children?: ReactNode }) {
  const { t, list, formatDate, formatDay } = useLocale();
  const colors = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
      <IconButton icon="back" look="raised" label={t('editor.date.previous')} onPress={() => onDate(zone.addDays(date, -1))} />
      <View style={{ flex: 1, alignItems: 'center' }}>
        <Touch
          accessibilityRole="button" accessibilityLabel={list([t('editor.date'), formatDate(date)])} accessibilityHint={t('editor.date.change')} onPress={onOpen}
          frame={{ minHeight: touch, borderRadius: radius.md, marginBottom: children ? -spacing.sm : 0 }}
          style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.md, paddingHorizontal: spacing.xs }}
          pressed={{ backgroundColor: colors.sunken }}
        >
          <AppText variant="heading" accessibilityRole="none" style={{ textAlign: 'center', flexShrink: 1 }}>{formatDay(date)}</AppText>
          <View style={{ paddingBottom: spacing.xs }}><Chevron direction="down" color={colors.text} /></View>
        </Touch>
        {children}
      </View>
      <IconButton icon="forward" look="raised" label={t('editor.date.next')} onPress={() => onDate(zone.addDays(date, 1))} />
    </View>
  );
}
