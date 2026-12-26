import { router } from 'expo-router';
import { useState } from 'react';
import { AccessibilityInfo, View } from 'react-native';

import { ActionTiles } from '@/components/action-tiles';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { DayTable } from '@/components/day-table';
import { showFailure } from '@/components/dialogs';
import { Notice } from '@/components/notice';
import { QueryView } from '@/components/query-view';
import { Sheet } from '@/components/sheet';
import { timeOf } from '@/core/next';
import type { ResolvedDay } from '@/core/types';
import type { DayDraft, Masjid, StoredDay } from '@/data/contract';
import { useStore, useStoreQuery } from '@/hooks/store-provider';
import { useLocale } from '@/i18n';
import { dayCheck } from '@/screens/editor/day-check';
import { draftFromDay, draftFromResolved, toSaveDay } from '@/screens/editor/draft';
import { useIssueText } from '@/screens/editor/issue-text';
import { loadEditor, type EditorData } from '@/screens/editor/use-day-editor';
import { spacing } from '@/theme';

import { canConfirm, estimateOf, guessesOn } from './estimate';

interface SheetProps {
  masjid: Masjid;
  day: ResolvedDay;
  saved: boolean;
  /** Opened to confirm, so the times to check come at once. */
  confirming?: boolean;
  onClose: () => void;
}

/** Where a day's estimates came from, and the ways to replace them with the masjid's own times. */
export function EstimateSheet({ masjid, day, saved, confirming = false, onClose }: SheetProps) {
  const { t, formatDate } = useLocale();
  const [checking, setChecking] = useState(confirming);
  const [busy, setBusy] = useState(false);
  const summary = estimateOf(day);
  const params = { id: masjid.id, date: day.date };
  const go = (open: () => void) => {
    onClose();
    open();
  };
  const edit = () => go(() => router.push({ pathname: '/masjid/[id]/timetable', params: saved ? params : { ...params, estimate: '1' } }));
  return (
    <Sheet visible title={t('estimate.title')} onClose={onClose} locked={busy}>
      {checking ? (
        <Check masjid={masjid} day={day} busy={busy} onBusy={setBusy} onSaved={onClose} />
      ) : (
        <>
          <View style={{ gap: spacing.sm }}>
            {!!summary && summary.estimated.length + summary.moved.length > 0 && (
              <AppText>{summary.from ? t('estimate.body.from', { date: formatDate(summary.from) }) : t('estimate.body.rule')}</AppText>
            )}
            {!!summary && summary.calculated.length > 0 && <AppText>{t('estimate.body.calculated')}</AppText>}
          </View>
          {canConfirm(day) && <Button title={t('estimate.confirm')} onPress={() => setChecking(true)} />}
        </>
      )}
      <ActionTiles
        disabled={busy}
        tiles={[
          { icon: 'camera', label: t('scan.title'), onPress: () => go(() => router.push({ pathname: '/masjid/[id]/scan', params })) },
          { icon: 'edit', label: t('estimate.type'), onPress: edit },
          { icon: 'dates', label: t('monthly.title'), onPress: () => go(() => router.push({ pathname: '/masjid/[id]/monthly', params: { id: masjid.id } })) },
        ]}
      />
    </Sheet>
  );
}

function Check(props: { masjid: Masjid; day: ResolvedDay; busy: boolean; onBusy: (busy: boolean) => void; onSaved: () => void }) {
  const { masjid, day } = props;
  const query = useStoreQuery(`confirm:${masjid.id}:${day.date}`, (s) => loadEditor(s, masjid.id, day.date));
  return <QueryView query={query}>{(data) => (data ? <Checked {...props} data={data} /> : null)}</QueryView>;
}

/** A saved day with its missing times filled in. They are marked, so that only the masjid's own times are learned from. */
function withGuesses(saved: StoredDay, day: ResolvedDay): DayDraft {
  const own = draftFromDay(saved), guesses = guessesOn(day);
  return {
    ...own,
    times: { ...own.times, ...Object.fromEntries(guesses.map((f) => [f, timeOf(day, f)!.at])) },
    estimatedAdhans: own.estimatedAdhans.filter((e) => !guesses.includes(e)),
    fromEstimate: [...new Set([...(own.fromEstimate ?? []), ...guesses])],
  };
}

/** The same checks as a typed day. Warnings are on screen before the button that accepts them. */
function Checked({ masjid, day: shown, data, busy, onBusy, onSaved }: Parameters<typeof Check>[0] & { data: EditorData }) {
  const { t, formatDate } = useLocale();
  const store = useStore();
  const issueText = useIssueText();
  // A one-day change stays a change on top. Saved into the day, it could no longer be taken back.
  const usual = data.times.withChanges(shown.date, {});
  const day = canConfirm(usual) ? usual : shown;
  const { existing } = data;
  const draft = existing ? withGuesses(existing, day) : { ...draftFromResolved(day), estimatedAdhans: [] };
  const issues = dayCheck(data, day.date)(draft);
  const blocked = issues.some((i) => i.severity === 'block');
  const save = async () => {
    const confirmed = toSaveDay(draft, existing?.source ?? 'estimate_confirmed', [...new Set(issues.map((i) => i.code))]);
    if (blocked || !confirmed) return;
    onBusy(true);
    try {
      // Where the day had nothing saved, anything saved since must not be written over.
      await store.saveDays(masjid.id, [existing ? { ...confirmed, keepPhoto: true, ifExists: 'replace' } : { ...confirmed, ifExists: 'stop' }]);
      AccessibilityInfo.announceForAccessibility(t('editor.saved', { date: formatDate(day.date) }));
      onSaved();
    } catch {
      showFailure(t, 'action');
    } finally {
      onBusy(false);
    }
  };
  return (
    <>
      <AppText>{t('estimate.check', { date: formatDate(day.date) })}</AppText>
      <View style={{ marginHorizontal: -spacing.edge }}><DayTable day={day} /></View>
      {issues.length > 0 && (
        <Notice tone={blocked ? 'danger' : 'warning'} title={t(blocked ? 'editor.errors' : 'editor.warnings', { count: issues.filter((i) => !blocked || i.severity === 'block').length })}>
          {issues.map((i) => <AppText key={`${i.code}${i.field}`} variant="label">{issueText(i)}</AppText>)}
          {blocked && <AppText variant="label">{t('estimate.check.blocked')}</AppText>}
        </Notice>
      )}
      {!blocked && <Button title={t('estimate.check.save')} loading={busy} onPress={save} />}
    </>
  );
}
