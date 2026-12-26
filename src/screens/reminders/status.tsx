import type { ReactNode } from 'react';
import { Linking } from 'react-native';

import { openExactAlarmSettings } from '@/alerts/port';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { showFailure } from '@/components/dialogs';
import { Notice } from '@/components/notice';
import { zone } from '@/core/zone';
import type { Masjid } from '@/data/contract';
import { useLocale } from '@/i18n';
import { useReminders } from '@/services/reminders-hook';
import { reminders } from '@/services/reminders-phone';
import { spacing } from '@/theme';

/** Whether reminders will come, in plain words, and the one thing to do if they will not. */
export function Status({ masjid, anyOn }: { masjid: Masjid; anyOn: boolean }) {
  const { t, formatDay } = useLocale();
  const { phone, report } = useReminders();
  if (!phone) return report?.status === 'unavailable' ? <Failed /> : null;
  if (phone.permission === 'unasked') {
    return (
      <Said title={t('reminders.setup.title')} body={t('reminders.setup.body')}>
        <Button title={t('reminders.setup.action')} onPress={() => void reminders.turnOn()} style={{ marginTop: spacing.sm }} />
      </Said>
    );
  }
  if (phone.permission === 'denied') {
    return (
      <Said tone="warning" title={t('reminders.denied.title')} body={t('reminders.denied.body')}>
        <Button
          variant="secondary" title={t('reminders.denied.action')} style={{ marginTop: spacing.sm }}
          onPress={() => void Linking.openSettings().catch(() => showFailure(t, 'action'))}
        />
      </Said>
    );
  }
  if (!anyOn) return <Notice title={t('reminders.off.title')}>{t('reminders.off.body')}</Notice>;
  if (report?.status === 'unavailable') return <Failed />;
  const until = report?.coverageEnds;
  return (
    <>
      {report && (
        <Said
          title={t('reminders.on.title')}
          body={until ? t('reminders.on.until', { date: formatDay(zone.today(masjid.timezone, until)) }) : t('reminders.on.empty')}
        >
          {report.status === 'partial' && <AppText variant="label">{t('reminders.on.partial')}</AppText>}
        </Said>
      )}
      {!phone.exact && (
        <Said tone="warning" title={t('reminders.exact.title')} body={t('reminders.exact.body')}>
          <Button variant="secondary" title={t('reminders.exact.action')} onPress={openExactAlarmSettings} style={{ marginTop: spacing.sm }} />
        </Said>
      )}
    </>
  );
}

function Failed() {
  const { t } = useLocale();
  return (
    <Said tone="warning" title={t('reminders.failed.title')} body={t('reminders.failed.body')}>
      <Button variant="secondary" title={t('action.tryAgain')} onPress={() => void reminders.now()} style={{ marginTop: spacing.sm }} />
    </Said>
  );
}

function Said({ tone, title, body, children }: { tone?: 'warning'; title: string; body: string; children?: ReactNode }) {
  return (
    <Notice tone={tone} title={title}>
      <AppText variant="label">{body}</AppText>
      {children}
    </Notice>
  );
}
