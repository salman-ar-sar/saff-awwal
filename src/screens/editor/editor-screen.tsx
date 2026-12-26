import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { AccessibilityInfo, View } from 'react-native';

import { ActionTiles } from '@/components/action-tiles';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { DateBar } from '@/components/date-bar';
import { DatePickerSheet } from '@/components/date-picker-sheet';
import { confirm, showFailure } from '@/components/dialogs';
import { Icon } from '@/components/icon';
import { MasjidNotFound } from '@/components/masjid-not-found';
import { Notice } from '@/components/notice';
import { QueryView } from '@/components/query-view';
import { Screen } from '@/components/screen';
import type { MethodId } from '@/core/calc';
import { isGuess } from '@/core/next';
import type { ServiceDate, Uuid } from '@/core/types';
import { photoUri } from '@/data/photos';
import { useStore, useStoreQuery } from '@/hooks/store-provider';
import { useMasjidName } from '@/hooks/use-masjid-name';
import { useToday } from '@/hooks/use-today';
import { useLocale } from '@/i18n';
import { PhotoPreview, PhotoStrip } from '@/screens/scan/photo-view';
import { ScanNotice } from '@/screens/scan/scan-notice';
import type { Scan } from '@/screens/scan/session';
import { spacing, useColors } from '@/theme';

import { CopySheet } from './copy-sheet';
import { BOARD_ORDER, emptyDraft, gapFor, iqamaAfter, isAdhan, isEmpty, type Field } from './draft';
import { useIssueText } from './issue-text';
import { NumberPad } from './number-pad';
import { TimesForm } from './times-form';
import { loadEditor, useDayEditor, type EditorData, type EditorStart, type ScanStart } from './use-day-editor';
import { useNumberPad } from './use-number-pad';
import { useFieldInView, useLeaving } from './use-times-screen';

interface EditorScreenProps {
  masjidId: Uuid;
  /** Leave out for today at the masjid. */
  date?: ServiceDate;
  start?: EditorStart;
  /** A saved date whose times fill the editor. Nothing is saved until the user saves. */
  copyDate?: ServiceDate;
  /** A board just read from a photo. Opens on the board's own date when that was read. */
  scan?: Scan | null;
  /** The masjid's first times, which end on Home. */
  first?: boolean;
  onSaved: () => void;
}

export function EditorScreen({ masjidId, ...props }: EditorScreenProps) {
  const query = useStoreQuery(`masjid:${masjidId}`, (s) => s.getMasjid(masjidId));
  if (query.status !== 'ready') return <Screen><QueryView query={query}>{() => null}</QueryView></Screen>;
  if (!query.data) return <MasjidNotFound />;
  return <DatedEditor masjidId={masjidId} timezone={query.data.timezone} {...props} />;
}

function DatedEditor({ masjidId, timezone, date: requested, start = null, copyDate, scan = null, first = false, onSaved }: EditorScreenProps & { timezone: string }) {
  const today = useToday(timezone);
  const [firstDate] = useState(scan?.board.date ?? requested ?? today); // an open editor stays on its date past midnight
  const [date, setDate] = useState(firstDate);
  const [scanned, setScanned] = useState<ScanStart | null>(() => scan && { scan, draft: { ...emptyDraft(firstDate), times: scan.board.times } });
  const query = useStoreQuery(`editor:${masjidId}:${date}`, (s) => loadEditor(s, masjidId, date, date === firstDate ? copyDate : undefined));
  if (query.status !== 'ready') return <Screen><QueryView query={query}>{() => null}</QueryView></Screen>;
  if (!query.data) return <MasjidNotFound />;
  // A new date is a new draft.
  return (
    <DayEditor
      key={date} data={query.data} date={date} today={today} start={date === firstDate ? start : null} scanned={scanned} first={first} onSaved={onSaved}
      onDate={(next, kept) => {
        setScanned(kept);
        setDate(next);
      }}
    />
  );
}

function DayEditor({ data, date, today, start, scanned, first, onDate, onSaved }: {
  data: EditorData;
  date: ServiceDate;
  today: ServiceDate;
  start: EditorStart;
  scanned: ScanStart | null;
  first: boolean;
  /** A scan moves to the new date with its corrections. Anything else starts afresh there. */
  onDate: (date: ServiceDate, kept: ScanStart | null) => void;
  onSaved: () => void;
}) {
  const { t, list, formatDate, formatDay } = useLocale();
  const colors = useColors();
  const store = useStore();
  const issueText = useIssueText();
  const masjidName = useMasjidName();
  const editor = useDayEditor(data, date, start, scanned);
  const [sheet, setSheet] = useState<'date' | 'copy' | null>(null);
  const [copiedFrom, setCopiedFrom] = useState<string | null>(editor.copiedDate && formatDate(editor.copiedDate));
  // Read once: after saving, the stored day exists, but this screen is already on its way out.
  const [hadTimes] = useState(data.existing !== null);

  const { draft, scan } = editor;
  const photo = scan?.photo.uri ?? (editor.savedPhoto && photoUri(editor.savedPhoto));
  const unclear = scan ? scan.board.unclear.filter((f) => draft.times[f] === undefined) : [];
  const typing = useNumberPad({
    times: draft.times, order: BOARD_ORDER, context: editor.pickContext, onSet: editor.set,
    after: (field, minutes) => iqamaAfter(field, minutes, draft.times, date, data.masjid.timezone),
  });
  const { pad } = typing;
  const guessedNow = (field: Field) => (isAdhan(field) ? draft.estimatedAdhans.includes(field) : editor.filled.includes(field));
  const dirty = editor.dirty || typing.dirty;

  const { leaveSafely, markSaved } = useLeaving(dirty, onSaved);
  const { scroller, content, onViewport, cellRef, toTop } = useFieldInView(pad?.field ?? null);

  const goToDate = (next: ServiceDate) => {
    if (next === date) return setSheet(null);
    // The calendar stays up behind the question: iOS drops a dialog raised while a sheet is closing.
    if (scan) onDate(next, { scan, draft });
    else if (dirty) leaveSafely(() => onDate(next, null));
    else onDate(next, null);
  };

  const save = async (accept: boolean) => {
    const result = await editor.save({ accept });
    if (result === 'saved') {
      AccessibilityInfo.announceForAccessibility(t('editor.saved', { date: formatDate(date) }));
      markSaved();
    } else if (result === 'failed') {
      showFailure(t, 'save');
    } else {
      toTop();
    }
  };

  const { errors, warnings } = editor;
  const summary = errors.length > 0 ? t('editor.errors', { count: errors.length }) : editor.warningsSeen ? t('editor.warnings', { count: warnings.length }) : null;
  const remove = () =>
    confirm({
      title: t('history.delete.title', { date: formatDate(date) }), body: t('history.delete.body'), destructive: true,
      confirm: t('action.delete'), cancel: t('action.cancel'),
      onConfirm: () => void store.deleteDay(data.masjid.id, date).then(markSaved, () => showFailure(t, 'delete')),
    });

  const scanMonth = () => router.replace({ pathname: '/masjid/[id]/monthly', params: { id: data.masjid.id, ...(first && { first: '1' }) } });
  const scanBoard = () => router.replace({ pathname: '/masjid/[id]/scan', params: { id: data.masjid.id, date, ...(first && { first: '1' }) } });
  // Only for an Adhan the board itself leaves blank, and only if the user asks for it.
  const guessed = scan && scan.board.blank.length > 0 ? data.times.guess(date) : null;
  const guesses = (scan?.board.blank ?? []).flatMap((field) => {
    if (!isAdhan(field) || draft.times[field] !== undefined) return [];
    const guess = guessed?.adhan[field] ?? null;
    if (!guess || !isGuess(guess) || guess.at < 0) return [];
    const prayer = t(`prayer.${field}`);
    // With nothing saved to go by, it is only as good as the method, so the method is named.
    const title = guess.from.kind === 'calculated'
      ? t('scan.estimate.method', { prayer, method: t(`method.${data.times.fit.settings.method as MethodId}`) }) : t('scan.estimate', { prayer });
    return [{ title, onPress: () => editor.estimate(field, guess.at) }];
  });
  const changed = Object.keys(data.times.changesOn(date)).length > 0;

  const notices = (
    <>
      {scan && <ScanNotice scan={scan} date={date} today={today} unclear={unclear.map((f) => t(`field.${f}`))} estimate={guesses} onToday={() => goToDate(today)} onAgain={scanBoard} />}
      {scan && hadTimes && <Notice tone="warning">{t('editor.existing')}</Notice>}
      {changed && (
        <Notice>
          <AppText variant="label">{t('change.inEditor')}</AppText>
          <Button
            variant="secondary" compact title={t('change.day')} style={{ alignSelf: 'flex-start', marginTop: spacing.sm }}
            onPress={() => router.push({ pathname: '/masjid/[id]/change', params: { id: data.masjid.id, date } })}
          />
        </Notice>
      )}
      {errors.length > 0 && (
        <Notice tone="danger" title={summary ?? ''}>
          {errors.map((i) => <AppText key={`${i.code}${i.field}`} variant="label">{issueText(i)}</AppText>)}
        </Notice>
      )}
      {editor.warningsSeen && (
        <Notice tone="warning" title={summary ?? ''}>
          {warnings.map((i) => <AppText key={`${i.code}${i.field}`} variant="label">{issueText(i)}</AppText>)}
          <AppText variant="label">{t('editor.warnings.body')}</AppText>
          <Button variant="secondary" title={t('editor.saveAnyway')} onPress={() => save(true)} style={{ marginTop: spacing.sm }} />
        </Notice>
      )}
      {copiedFrom !== null && <Notice>{t('editor.copied', { source: copiedFrom })}</Notice>}
      {copiedFrom === null && editor.startedFromCalculation && <Notice tone="estimate">{t('editor.calculated')}</Notice>}
      {copiedFrom === null && editor.calculationIncomplete && (
        <Notice tone="warning">
          {editor.sunTooHigh.map((e) => <AppText key={e} variant="label">{t('editor.calculated.sunTooHigh', { prayer: t(`prayer.${e}`) })}</AppText>)}
          {editor.otherTimesMissing && <AppText variant="label">{t('editor.calculated.failed')}</AppText>}
        </Notice>
      )}
    </>
  );

  return (
    <Screen
      scrollRef={scroller}
      onViewport={onViewport}
      footer={<Button title={scan ? t('scan.save', { date: formatDay(date) }) : t(hadTimes ? 'editor.save.changes' : 'editor.save')} loading={editor.saving} onPress={() => save(false)} />}
      dock={pad && (
        <NumberPad
          pad={pad}
          date={date}
          estimated={guessedNow(pad.field)}
          photo={scan && pad.field in scan.board.boxes && <PhotoStrip photo={scan.photo} box={scan.board.boxes[pad.field as keyof typeof scan.board.boxes]!} />}
          gap={gapFor(pad.field, { ...draft.times, [pad.field]: pad.preview }, date, data.masjid.timezone)}
        />
      )}
    >
      <Stack.Screen
        options={{
          // The date bar gives its room to the table while the pad is open, so the date moves up here.
          title: pad ? formatDay(date) : t(hadTimes ? 'editor.title' : 'editor.title.add'),
        }}
      />
      <View ref={content} collapsable={false} style={{ gap: spacing.lg }}>
        {!pad && (
          <DateBar date={date} onDate={goToDate} onOpen={() => setSheet('date')}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
              {hadTimes && <Icon name="check" size={16} color={colors.textMuted} />}
              <AppText variant="label" tone="muted" style={{ flexShrink: 1, textAlign: 'center' }}>
                {list([data.several && masjidName(data.masjid), t(hadTimes ? 'editor.state.saved' : 'editor.state.none')])}
              </AppText>
            </View>
          </DateBar>
        )}
        {!pad && photo && <PhotoPreview uri={photo} />}
        {!pad && notices}
        {!pad && !scan && (
          <ActionTiles
            tiles={[
              { icon: 'camera', label: t('scan.title'), onPress: scanBoard },
              { icon: 'copy', label: t('copy.title'), onPress: () => setSheet('copy') },
              { icon: 'dates', label: t('monthly.title'), onPress: scanMonth },
            ]}
          />
        )}
        {!pad && editor.iqamas && (
          <View style={{ gap: spacing.xs }}>
            <Button variant="secondary" title={t('editor.iqama.fill')} disabled={editor.iqamas.count === 0} onPress={editor.iqamas.fill} />
            <AppText variant="label" tone="muted">{t(editor.iqamas.count === 0 ? 'editor.iqama.needsAdhan' : 'editor.iqama.detail')}</AppText>
          </View>
        )}
        <TimesForm
          draft={draft}
          guessed={guessedNow}
          timezone={data.masjid.timezone}
          issues={[...errors, ...(errors.length > 0 ? [] : warnings)]}
          unclear={unclear}
          active={pad && { field: pad.field, typing: pad.untouched ? undefined : pad.text }}
          onOpen={typing.open}
          cellRef={cellRef}
        />
        {draft.estimatedAdhans.length + editor.filled.length > 0 && <AppText variant="label" tone="estimate">{t('editor.estimate.hint')}</AppText>}
        {hadTimes && !pad && (
          <Button variant="danger" compact title={t('editor.delete')} onPress={remove} style={{ alignSelf: 'flex-start', marginTop: spacing.lg }} />
        )}
      </View>

      {sheet === 'date' && <DatePickerSheet masjidId={data.masjid.id} value={date} today={today} onPick={goToDate} onClose={() => setSheet(null)} />}
      {sheet === 'copy' && (
        <CopySheet
          masjid={data.masjid}
          date={date}
          onClose={() => setSheet(null)}
          onPick={(day, name) => {
            const fill = () => {
              editor.fillFrom(day);
              setCopiedFrom(name);
              typing.close();
              setSheet(null);
            };
            if (isEmpty(draft) && !typing.dirty) return fill();
            confirm({
              title: t('copy.replace.title'), body: t('copy.replace.body'),
              confirm: t('copy.replace.confirm'), cancel: t('action.cancel'), onConfirm: fill,
            });
          }}
        />
      )}
    </Screen>
  );
}
