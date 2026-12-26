import { router } from 'expo-router';
import { View } from 'react-native';

import { AppText } from '@/components/app-text';
import { Chevron } from '@/components/chevron';
import { useTimeLabel } from '@/components/time-cell';
import { Touch } from '@/components/touch';
import { isGuess } from '@/core/next';
import type { Timed } from '@/core/types';
import type { Masjid } from '@/data/contract';
import { useLocale } from '@/i18n';
import { continuous, radius, spacing, useColors } from '@/theme';

import { inRamadan, useRamadan } from './use-ramadan';

/** Suhoor and Iftar at a glance. Nothing at all outside Ramadan, unless the preview is on. */
export function RamadanCard({ masjid }: { masjid: Masjid }) {
  const { t, list, formatTime } = useLocale();
  const colors = useColors();
  const label = useTimeLabel();
  const query = useRamadan(masjid);
  if (query.status !== 'ready') return null;
  const { active, preview, day, today } = query.data;
  if (!(active || preview) || !day.ramadan) return null;

  const times: [string, Timed | null][] = [[t('ramadan.suhoor'), day.ramadan.suhoorEnds], [t('ramadan.iftar'), day.ramadan.iftar]];
  const title = active && inRamadan(day) ? t('ramadan.day', { day: day.hijri!.day }) : t('ramadan.title');
  const tomorrow = day.date > today && t('home.tomorrow');
  return (
    <Touch
      accessibilityRole="button"
      accessibilityLabel={list([title, tomorrow, ...times.map(([name, time]) => label({ label: name, value: time?.at, estimated: isGuess(time) }))])}
      onPress={() => router.push('/ramadan')}
      frame={[{ borderRadius: radius.lg, backgroundColor: colors.surface, overflow: 'hidden' }, continuous]}
      style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.lg }}
      pressed={{ backgroundColor: colors.sunken }}
    >
      <View style={{ flex: 1, gap: spacing.xs }}>
        <AppText variant="bodyStrong">{list([title, tomorrow])}</AppText>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.xl, rowGap: spacing.xs }}>
          {times.map(([name, time]) => (
            <View key={name}>
              <AppText variant="caption" tone="muted">{name}</AppText>
              <AppText variant="timeStrong" tone={isGuess(time) ? 'estimate' : 'default'}>{time ? formatTime(time.at) : '–'}</AppText>
              {isGuess(time) && <AppText variant="mark" tone="estimate" style={{ borderTopWidth: 2, borderStyle: 'dashed', borderColor: colors.estimate }}>{t('time.estimate')}</AppText>}
            </View>
          ))}
        </View>
      </View>
      <Chevron direction="forward" />
    </Touch>
  );
}
