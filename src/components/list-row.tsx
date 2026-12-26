import type { ReactNode } from 'react';
import { ActivityIndicator, View, type AccessibilityRole } from 'react-native';

import { useLocale } from '@/i18n';
import { spacing, useColors } from '@/theme';

import { AppText } from './app-text';
import { Chevron } from './chevron';
import { Icon, type IconName } from './icon';
import { Touch } from './touch';

interface ListRowProps {
  title: string;
  detail?: string | null;
  /** What the row does, drawn at its start. */
  icon?: IconName;
  /** At the end, before any chevron. */
  badge?: ReactNode;
  tone?: 'default' | 'danger';
  /** Without onPress the row is plain text, and says so to a screen reader. */
  onPress?: () => void;
  /** Off for a row that acts where it is rather than opening something. Down and up for one that opens in place. */
  chevron?: boolean | 'down' | 'up';
  /** Working on it. */
  busy?: boolean;
  accessibilityRole?: AccessibilityRole;
  accessibilityLabel?: string;
  accessibilityHint?: string;
}

export function ListRow({ title, detail, icon, badge, tone = 'default', onPress, chevron = true, busy = false, accessibilityRole = 'button', accessibilityLabel, accessibilityHint }: ListRowProps) {
  const colors = useColors();
  const { list } = useLocale();
  const body = (
    <>
      {icon && (busy ? <ActivityIndicator color={colors.accent} style={{ width: 23 }} /> : <Icon name={icon} size={23} color={colors.accent} />)}
      <View style={{ flex: 1, gap: 2 }}>
        <AppText variant="bodyStrong" tone={tone}>{title}</AppText>
        {detail ? <AppText variant={icon ? 'caption' : 'label'} tone="muted">{detail}</AppText> : null}
      </View>
      {badge}
      {onPress && chevron && <Chevron direction={chevron === true ? 'forward' : chevron} />}
    </>
  );
  const layout = {
    flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 52,
    paddingHorizontal: spacing.lg, paddingVertical: spacing.md,
  } as const;
  if (!onPress) return <View accessible accessibilityLabel={accessibilityLabel} style={layout}>{body}</View>;
  return (
    <Touch
      accessibilityRole={accessibilityRole}
      accessibilityState={{ busy, expanded: typeof chevron === 'string' ? chevron === 'up' : undefined }}
      accessibilityHint={accessibilityHint}
      accessibilityLabel={accessibilityLabel ?? list([title, detail])}
      onPress={onPress}
      style={layout}
      pressed={{ backgroundColor: colors.sunken }}
      ink={tone === 'danger' ? 'danger' : 'text'}
    >
      {body}
    </Touch>
  );
}
