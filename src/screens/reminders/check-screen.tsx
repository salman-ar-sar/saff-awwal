import { getCalendars } from 'expo-localization';
import { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';

import type { PendingAlert } from '@/alerts/port';
import type { AlertReport } from '@/alerts/refresh';
import type { SoundIssue } from '@/alerts/sounds';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { showFailure } from '@/components/dialogs';
import { ListRow } from '@/components/list-row';
import { MasjidNotFound } from '@/components/masjid-not-found';
import { Notice } from '@/components/notice';
import { QueryView } from '@/components/query-view';
import { Screen } from '@/components/screen';
import type { AlertPref, EpochMs } from '@/core/types';
import { isValid, offsetMinutes, sameZone, zone } from '@/core/zone';
import type { Masjid } from '@/data/contract';
import { useStoreQuery } from '@/hooks/store-provider';
import { useNow } from '@/hooks/use-now';
import { useLocale } from '@/i18n';
import { Section } from '@/screens/estimates/section';
import { heard } from '@/services/reminders';
import { useReminders } from '@/services/reminders-hook';
import { reminders } from '@/services/reminders-phone';
import { spacing } from '@/theme';

import { Status } from './status';

const SHOWN = 5;

export function ReminderCheckScreen() {
  const { t } = useLocale();
  const query = useStoreQuery('reminder-check', async (s) => {
    const { activeMasjidId: id } = await s.settings();
    const masjid = id && (await s.getMasjid(id));
    return masjid ? { masjid, prefs: await s.alertPrefs(id) } : null;
  });
  if (query.status === 'ready' && !query.data) return <MasjidNotFound />;
  return (
    <Screen title={t('reminders.check')}>
      <QueryView query={query}>{(data) => data && <Check {...data} />}</QueryView>
    </Screen>
  );
}

/** What the phone itself says it holds, read again after every refresh. */
function useHeld(report: AlertReport | null): PendingAlert[] | null {
  const [held, setHeld] = useState<PendingAlert[] | null>(null);
  useEffect(() => {
    let current = true;
    reminders.list().then((found) => current && setHeld(found), () => current && setHeld(null));
    return () => {
      current = false;
    };
  }, [report]);
  return held;
}

function Check({ masjid, prefs }: { masjid: Masjid; prefs: AlertPref[] }) {
  const { t } = useLocale();
  const { phone, report } = useReminders();
  const held = useHeld(report);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const moment = useMoment();
  const own = moment(masjid.timezone);

  const again = async () => {
    setBusy(true);
    await reminders.again();
    setBusy(false);
  };
  const test = () => {
    const like = heard(prefs.find((p) => p.enabled) ?? prefs[0]!);
    reminders.test(like.soundKey, like.vibrate).then(() => setSent(true), () => showFailure(t, 'action'));
  };
  return (
    <>
      <Status masjid={masjid} anyOn={prefs.some((p) => p.enabled)} />
      <View style={{ gap: spacing.md }}>
        <Button title={t('reminders.check.again')} loading={busy} onPress={again} />
        <Button variant="secondary" title={t('reminders.check.test')} disabled={phone?.permission !== 'granted'} onPress={test} />
        {sent && <Notice>{t('reminders.check.test.sent')}</Notice>}
      </View>
      <Card divided>
        <ListRow
          title={t('reminders.check.last')}
          detail={report ? `${t(`reminders.check.${report.status}`)}\n${moment(phoneZone() ?? masjid.timezone)(report.at)}` : t('reminders.check.never')}
        />
        <ListRow title={t('reminders.check.count')} detail={held ? String(held.length) : '–'} />
        {report?.coverageEnds != null && <ListRow title={t('reminders.check.until')} detail={own(report.coverageEnds)} />}
      </Card>
      {report && <Problems report={report} />}
      <Section title={t('reminders.check.next')}>
        {held && held.length > 0 ? (
          <Card divided>
            {held.slice(0, SHOWN).map((a) => (
              <ListRow key={a.id} title={a.body ?? a.title ?? ''} detail={a.fireAt === null ? null : own(a.fireAt)} />
            ))}
          </Card>
        ) : <AppText tone="muted">{t('reminders.check.next.none')}</AppText>}
      </Section>
      <Section title={t('reminders.check.phone')}>
        <Card divided>
          <ListRow
            title={t('reminders.check.permission')}
            detail={phone && t(({ granted: 'reminders.check.allowed', denied: 'reminders.check.notAllowed', unasked: 'reminders.check.notAsked' } as const)[phone.permission])}
          />
          {Platform.OS === 'android' && phone && (
            <ListRow title={t('reminders.check.exact')} detail={t(phone.exact ? 'reminders.check.allowed' : 'reminders.check.notAllowed')} />
          )}
          <ZoneRow masjid={masjid} />
        </Card>
      </Section>
      <Section title={t('reminders.check.focus')} body={t('reminders.check.focus.body')}>{null}</Section>
      {Platform.OS === 'android' && <Section title={t('reminders.check.battery')} body={t('reminders.check.battery.body')}>{null}</Section>}
    </>
  );
}

const issueWords = (issue: SoundIssue) =>
  issue === 'adhan_missing' || issue === 'adhan_unapproved' ? 'reminders.check.sound.adhan' : issue === 'custom_missing' ? 'reminders.check.sound.custom' : 'reminders.check.sound.other';

function Problems({ report }: { report: AlertReport }) {
  const { t } = useLocale();
  const { failures, stuck, soundIssues, dropped, error } = report;
  // A cancel that failed is in both lists.
  const failed = failures.filter((f) => !stuck.includes(f.id));
  const technical = [...new Set([error, ...failures.map((f) => f.message)].filter(Boolean))].join('; ');
  const lines = [
    failed.length > 0 && t('reminders.check.failures', { count: failed.length }),
    stuck.length > 0 && t('reminders.check.stuck', { count: stuck.length }),
    ...new Set(soundIssues.map((s) => t(issueWords(s.issue)))),
  ].filter((line): line is string => !!line);
  return (
    <>
      {(lines.length > 0 || technical !== '') && (
        <Notice tone="warning" title={t('reminders.check.problems')}>
          {lines.map((line) => <AppText key={line} variant="label">{line}</AppText>)}
          {technical !== '' && <AppText variant="caption" tone="muted" selectable>{t('reminders.check.technical', { text: technical })}</AppText>}
        </Notice>
      )}
      {dropped > 0 && <AppText variant="label" tone="muted">{t('reminders.check.full', { count: dropped })}</AppText>}
    </>
  );
}

function phoneZone(): string | null {
  const tz = getCalendars()[0]?.timeZone;
  return tz && isValid(tz) ? tz : null;
}

function ZoneRow({ masjid }: { masjid: Masjid }) {
  const { t } = useLocale();
  const now = useNow();
  const phone = phoneZone();
  const same = phone !== null && (sameZone(phone, masjid.timezone) || offsetMinutes(now, phone) === offsetMinutes(now, masjid.timezone));
  return (
    <ListRow
      title={t('reminders.check.zone')}
      detail={same ? t('reminders.check.zone.same') : t('reminders.check.zone.differs', { phone: phone ?? '–', masjid: masjid.timezone })}
    />
  );
}

/** "Friday 25 December, 12:35 PM" on the clock of a place. */
function useMoment() {
  const { list, formatDay, formatTime } = useLocale();
  return (tz: string) => (at: EpochMs) => {
    const date = zone.today(tz, at);
    return list([formatDay(date), formatTime(zone.toWall(date, at, tz))]);
  };
}
