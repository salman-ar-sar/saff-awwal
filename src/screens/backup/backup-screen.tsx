import { useEffect, useState } from 'react';
import { Alert, Platform, View } from 'react-native';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { confirm, showFailure } from '@/components/dialogs';
import { Notice } from '@/components/notice';
import { Screen } from '@/components/screen';
import { checkBackup, type BackupSummary } from '@/data/backup';
import type { BackupProblem } from '@/data/contract';
import { useStore, useStoreQuery } from '@/hooks/store-provider';
import { useAnnounce } from '@/hooks/use-announce';
import { useLocale } from '@/i18n';
import { spacing } from '@/theme';

import { clearShared, phoneDate, pickBackup, saveBackup, shareBackup } from './backup-file';

const KINDS = ['unreadable', 'too_large', 'not_json', 'wrong_format', 'newer_version'] as const;
type Kind = (typeof KINDS)[number] | 'damaged';
/** The first problem names the kind of file. Anything found further in means the file is ours, but not whole. */
const kindOf = (problems: BackupProblem[]): Kind => KINDS.find((k) => k === problems[0]?.code) ?? 'damaged';

type Restore =
  | { step: 'start' }
  | { step: 'problem'; kind: Kind }
  | { step: 'check'; json: string; summary: BackupSummary }
  | { step: 'done'; missingSounds: number };

export function BackupScreen() {
  const { t } = useLocale();
  useEffect(clearShared, []);
  // A new phone has nothing to save and nothing to lose.
  const empty = useStoreQuery('masjids', (s) => s.listMasjids()).data?.length === 0;
  return (
    <Screen title={t('backup.title')}>
      <View style={{ gap: spacing.sm }}>
        <AppText>{t('backup.body')}</AppText>
        <AppText tone="muted">{t('backup.not')}</AppText>
      </View>
      {!empty && <SaveBackup />}
      <RestoreBackup empty={empty} />
    </Screen>
  );
}

function SaveBackup() {
  const { t } = useLocale();
  const store = useStore();
  const [busy, setBusy] = useState<'save' | 'share' | null>(null);
  const [saved, setSaved] = useState(false);
  useAnnounce(saved && t('backup.saved'));
  const run = async (kind: 'save' | 'share') => {
    setBusy(kind);
    setSaved(false);
    try {
      const json = await store.exportBackup();
      if (kind === 'share') return await shareBackup(json, t('backup.save'));
      await saveBackup(json);
      setSaved(true);
    } catch {
      Alert.alert(t('backup.save.failed.title'), t('backup.save.failed.body'), [{ text: t('action.close') }]);
    } finally {
      setBusy(null);
    }
  };
  // The iPhone's share sheet has "Save to Files" itself.
  const android = Platform.OS === 'android';
  return (
    <View style={{ gap: spacing.md }}>
      <Button title={t('backup.save')} loading={busy === (android ? 'save' : 'share')} disabled={busy !== null} onPress={() => run(android ? 'save' : 'share')} />
      {android && <Button variant="secondary" title={t('backup.share')} loading={busy === 'share'} disabled={busy !== null} onPress={() => run('share')} />}
      {saved && <Notice title={t('backup.saved')} />}
      <AppText variant="label" tone="muted" style={{ paddingHorizontal: spacing.lg }}>{t('backup.save.private')}</AppText>
    </View>
  );
}

function RestoreBackup({ empty }: { empty: boolean }) {
  const { t, formatDate } = useLocale();
  const store = useStore();
  const [state, setState] = useState<Restore>({ step: 'start' });
  const [busy, setBusy] = useState(false);
  useAnnounce(state.step === 'done' && t('backup.done.title'));

  const choose = async () => {
    setBusy(true);
    const picked = await pickBackup();
    setBusy(false);
    if (!picked) return; // whatever was here before stays
    if ('problem' in picked) return setState({ step: 'problem', kind: picked.problem });
    const { problems, summary } = checkBackup(picked.text);
    setState(summary ? { step: 'check', json: picked.text, summary } : { step: 'problem', kind: kindOf(problems) });
  };
  const restore = async (json: string) => {
    setBusy(true);
    try {
      const result = await store.restoreBackup(json);
      setState(result.ok ? { step: 'done', missingSounds: result.missingSounds.length } : { step: 'problem', kind: kindOf(result.problems) });
    } catch {
      showFailure(t, 'action');
    } finally {
      setBusy(false);
    }
  };
  const made = state.step === 'check' ? formatDate(phoneDate(Date.parse(state.summary.exportedAt))) : '';
  const ask = (json: string) =>
    confirm({
      title: t('backup.confirm.title'), body: t('backup.confirm.body', { date: made }), destructive: true,
      confirm: t('backup.replace'), cancel: t('action.cancel'), onConfirm: () => void restore(json),
    });

  return (
    <View style={{ gap: spacing.md }}>
      <View style={{ gap: spacing.xs }}>
        <AppText variant="heading">{t('backup.restore')}</AppText>
        <AppText tone="muted">{t('backup.restore.body')}</AppText>
      </View>
      {state.step === 'problem' && (
        <Notice tone="danger" title={t('backup.problem.title')}>
          <AppText variant="label">{t(`backup.problem.${state.kind}`)}</AppText>
          <AppText variant="label">{t('backup.problem.unchanged')}</AppText>
        </Notice>
      )}
      {state.step === 'done' && (
        <Notice title={t('backup.done.title')}>
          <AppText variant="label">{t('backup.done.body')}</AppText>
          {state.missingSounds > 0 && <AppText variant="label">{t('backup.done.sounds', { count: state.missingSounds })}</AppText>}
        </Notice>
      )}
      {state.step === 'check' && (
        <>
          <Card>
            <AppText variant="section">{t('backup.found')}</AppText>
            <AppText variant="bodyStrong">{t('backup.found.masjids', { count: state.summary.masjids })}</AppText>
            <AppText variant="bodyStrong">{t('backup.found.days', { count: state.summary.days })}</AppText>
            {state.summary.from && state.summary.to && (
              <AppText>
                {state.summary.from === state.summary.to ? formatDate(state.summary.from)
                  : t('backup.found.range', { from: formatDate(state.summary.from), to: formatDate(state.summary.to) })}
              </AppText>
            )}
            <AppText tone="muted">{t('backup.found.made', { date: made })}</AppText>
          </Card>
          {empty ? (
            <Button title={t('backup.restore')} loading={busy} onPress={() => void restore(state.json)} />
          ) : (
            <>
              <Notice tone="warning" title={t('backup.warning.title')}>
                <AppText variant="label">{t('backup.warning.body')}</AppText>
              </Notice>
              <Button variant="danger" title={t('backup.replace')} loading={busy} onPress={() => ask(state.json)} />
            </>
          )}
          <Button variant="quiet" title={t('action.cancel')} disabled={busy} onPress={() => setState({ step: 'start' })} />
        </>
      )}
      <Button
        variant="secondary" title={t(state.step === 'start' || state.step === 'done' ? 'backup.choose' : 'backup.chooseOther')}
        loading={busy && state.step !== 'check'} disabled={busy} onPress={choose}
      />
    </View>
  );
}
