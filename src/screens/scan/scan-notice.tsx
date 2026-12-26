import { View } from 'react-native';

import { AppText } from '@/components/app-text';
import { Badge } from '@/components/badge';
import { Button } from '@/components/button';
import { Notice } from '@/components/notice';
import type { ServiceDate } from '@/core/types';
import { useLocale } from '@/i18n';
import { spacing } from '@/theme';

import type { Scan } from './session';

/** What was read, what was not, and which date it is for. Nothing here is certain until the user has looked. */
export function ScanNotice({ scan, date, today, unclear, onToday, onAgain, estimate }: {
  scan: Scan;
  date: ServiceDate;
  today: ServiceDate;
  /** Still empty because it was not clear. */
  unclear: string[];
  onToday: () => void;
  onAgain: () => void;
  /** Offered where the board leaves an Adhan blank. */
  estimate: { title: string; onPress: () => void }[];
}) {
  const { t, list, formatDate } = useLocale();
  const { board } = scan;
  const blank = board.blank.map((f) => t(`field.${f}`));
  const doubt = unclear.length > 0;
  return (
    <Notice tone={doubt || board.date === null ? 'warning' : 'info'}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm }}>
        <AppText variant="bodyStrong">{t('scan.result', { count: Object.keys(board.times).length })}</AppText>
        <Badge tone={doubt ? 'muted' : 'accent'} label={doubt ? t('scan.toCheck', { count: unclear.length }) : t('scan.clear')} />
      </View>
      <AppText variant="label">{t('scan.compare')}</AppText>
      {doubt && <AppText variant="label" tone="warning">{t('scan.unclear', { fields: list(unclear) })}</AppText>}
      {doubt && <Button variant="secondary" compact title={t('scan.again')} onPress={onAgain} style={{ marginVertical: spacing.xs }} />}
      {blank.length > 0 && <AppText variant="label">{t('scan.blank', { fields: list(blank) })}</AppText>}
      {estimate.map(({ title, onPress }) => (
        <Button key={title} variant="secondary" compact title={title} onPress={onPress} style={{ marginVertical: spacing.xs }} />
      ))}
      {board.date === null && <AppText variant="label" tone="warning">{t('scan.date.unread', { date: formatDate(date) })}</AppText>}
      {board.date !== null && board.date === date && date !== today && (
        <>
          <AppText variant="label">{t('scan.date.other', { date: formatDate(date) })}</AppText>
          <Button variant="secondary" compact title={t('scan.date.today')} onPress={onToday} style={{ alignSelf: 'flex-start', marginTop: spacing.sm }} />
        </>
      )}
      {board.date !== null && board.date !== date && <AppText variant="label" tone="warning">{t('scan.date.changed', { date: formatDate(board.date) })}</AppText>}
    </Notice>
  );
}
