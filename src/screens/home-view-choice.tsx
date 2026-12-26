import type { ReactNode } from 'react';
import { Platform, View, type DimensionValue } from 'react-native';

import { AppText } from '@/components/app-text';
import { Card } from '@/components/card';
import { Icon } from '@/components/icon';
import { useStackedTimes } from '@/components/times-table';
import { Touch } from '@/components/touch';
import type { AppSettings } from '@/data/contract';
import { useLocale } from '@/i18n';
import { continuous, radius, spacing, useColors } from '@/theme';

type HomeView = AppSettings['homeView'];
const VIEWS: readonly HomeView[] = ['front_row', 'day_line'];
const RING = 2.5;

/** Which of its two views the Today tab uses, each shown as a small drawing. */
export function HomeViewChoice({ value, onChange }: { value: HomeView; onChange: (view: HomeView) => void }) {
  const { t, list } = useLocale();
  const colors = useColors();
  const stacked = useStackedTimes();
  return (
    <Card style={{ paddingHorizontal: 14, paddingTop: 12, paddingBottom: 14, gap: 10 }}>
      <AppText variant="bodyStrong" accessibilityRole="header">{t('settings.home')}</AppText>
      <View accessibilityRole="radiogroup" accessibilityLabel={t('settings.home')} style={{ flexDirection: stacked ? 'column' : 'row', gap: 10 }}>
        {VIEWS.map((view) => {
          const checked = view === value;
          const name = t(`settings.home.${view}`);
          const detail = t(`settings.home.${view}.detail`);
          const line = checked ? RING : 1;
          return (
            <Touch
              key={view} accessibilityRole="radio" accessibilityState={{ checked }} accessibilityLabel={list([name, detail])}
              onPress={() => onChange(view)}
              frame={[{ flex: stacked ? undefined : 1, borderRadius: 14, borderWidth: line, borderColor: checked ? colors.accent : colors.control }, continuous]}
              style={{ padding: 7 - line, paddingBottom: spacing.md - line }}
              pressed={{ backgroundColor: colors.sunken }}
            >
              {view === 'front_row' ? <FrontRowDrawing /> : <DayLineDrawing />}
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 5, paddingTop: 9 }}>
                <AppText variant="bodyStrong" style={{ flex: 1 }}>{name}</AppText>
                <Mark checked={checked} />
              </View>
              <AppText variant="caption" tone="muted" style={{ paddingHorizontal: 5 }}>{detail}</AppText>
            </Touch>
          );
        })}
      </View>
    </Card>
  );
}

/** A tick on iOS, a radio button on Android. */
function Mark({ checked }: { checked: boolean }) {
  const colors = useColors();
  const middle = { alignItems: 'center', justifyContent: 'center' } as const;
  if (Platform.OS === 'android') {
    return (
      <View style={[middle, { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: checked ? colors.accent : colors.control }]}>
        {checked && <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: colors.accent }} />}
      </View>
    );
  }
  return (
    <View style={[middle, { width: 22, height: 22, borderRadius: 11, borderWidth: checked ? 0 : 1.5, borderColor: colors.control, backgroundColor: checked ? colors.accent : undefined }]}>
      {checked && <Icon name="check" size={14} color={colors.onAccent} />}
    </View>
  );
}

/** Drawn from the app's own colours, so it follows light, dark and the reading direction. Says nothing a screen reader needs. */
function Drawing({ children, background }: { children: ReactNode; background?: string }) {
  const colors = useColors();
  return (
    <View
      accessibilityElementsHidden importantForAccessibility="no-hide-descendants" pointerEvents="none"
      style={[{ height: 92, borderRadius: radius.sm, overflow: 'hidden', backgroundColor: colors.background, backgroundImage: background }, continuous]}
    >
      {children}
    </View>
  );
}

function Bar({ top, start, end, width, height = 5, light = false }: { top: number; start?: number; end?: number; width: number; height?: number; light?: boolean }) {
  const colors = useColors();
  return (
    <View
      style={{
        position: 'absolute', top, start, end, width, height, borderRadius: height / 2,
        backgroundColor: light ? colors.onCarpet : colors.control, opacity: light ? 0.9 : 0.55,
      }}
    />
  );
}

/** Rows of a table: a name and two times. */
function Lines({ from, tops, names }: { from: number; tops: readonly number[]; names: readonly number[] }) {
  return tops.map((top, i) => (
    <View key={top} style={{ position: 'absolute', top: 0, bottom: 0, start: 0, end: 0 }}>
      <Bar top={top} start={from} width={names[i]!} />
      <Bar top={top} end={36} width={16} />
      <Bar top={top} end={10} width={16} />
    </View>
  ));
}

function FrontRowDrawing() {
  const colors = useColors();
  const percent = (n: number): DimensionValue => `${(n / 11) * 100}%`;
  return (
    <Drawing>
      <View style={{ height: 58, overflow: 'hidden', backgroundImage: `linear-gradient(${colors.carpetTop}, ${colors.carpetBottom})`, backgroundColor: colors.carpetBottom }}>
        <Bar light top={9} start={10} width={34} height={4} />
        <AppText variant="clock" tone="onCarpet" allowFontScaling={false} style={{ position: 'absolute', top: 15, start: 10, fontSize: 25, lineHeight: 28, letterSpacing: -1 }}>4:05</AppText>
        <View style={{ position: 'absolute', top: 44, start: 0, end: 0, height: 20, flexDirection: 'row', gap: 1 }}>
          {Array.from({ length: 11 }, (_, i) => (
            <View key={i} style={{ flex: 1, borderRadius: 1, backgroundColor: i > 2 && i < 8 ? colors.window : colors.unlit }} />
          ))}
        </View>
        <View style={{ position: 'absolute', top: 43, start: percent(3), width: percent(5), height: 3, borderRadius: 1.5, backgroundColor: colors.lightTop, boxShadow: `0 0 8px ${colors.spill}` }} />
      </View>
      <Lines from={10} tops={[66, 75, 84]} names={[34, 42, 28]} />
    </Drawing>
  );
}

function DayLineDrawing() {
  const colors = useColors();
  return (
    <Drawing background={`linear-gradient(${colors.carpetTop}, ${colors.carpetBottom} 30px, ${colors.carpetTop})`}>
      <Bar light top={8} start={10} width={34} height={4} />
      <Bar light top={17} start={10} width={72} height={7} />
      <View style={{ position: 'absolute', top: 32, bottom: 0, start: 22, end: 0, borderTopStartRadius: 9, backgroundColor: colors.background }} />
      {[34, 49, 64, 79].map((top) => (
        <View key={top} style={{ position: 'absolute', top, start: 0, width: 22, height: 13, borderRadius: 1, backgroundColor: colors.unlit }} />
      ))}
      <View style={{ position: 'absolute', top: 60, start: 0, width: 22, height: 3, backgroundColor: colors.lightTop, boxShadow: `0 0 8px ${colors.spill}` }} />
      <Lines from={32} tops={[40, 52, 60, 76]} names={[26, 34, 24, 30]} />
    </Drawing>
  );
}
