import { Stack } from 'expo-router';
import { useState } from 'react';
import { AccessibilityInfo, View } from 'react-native';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { showFailure } from '@/components/dialogs';
import { MasjidNotFound } from '@/components/masjid-not-found';
import { Notice } from '@/components/notice';
import { QueryView } from '@/components/query-view';
import { Screen } from '@/components/screen';
import { isGuess, timeOf } from '@/core/next';
import type { Issue, Prayer, ServiceDate, Uuid } from '@/core/types';
import type { Masjid } from '@/data/contract';
import { useStore, useStoreQuery } from '@/hooks/store-provider';
import { useMasjidName } from '@/hooks/use-masjid-name';
import { useToday } from '@/hooks/use-today';
import { useLocale } from '@/i18n';
import { isLeftOut } from '@/screens/home/estimate';
import { loadTimes, type DayChanges, type MasjidTimes } from '@/services/resolved-days';
import { spacing } from '@/theme';

import { BOARD_ORDER, draftFromResolved, gapFor, iqamaAfter, PRAYERS, type Field } from './draft';
import { useIssueText } from './issue-text';
import { NumberPad } from './number-pad';
import { TimesForm } from './times-form';
import { useNumberPad } from './use-number-pad';
import { useFieldInView, useLeaving } from './use-times-screen';

/** One date that differs from the usual, without touching what is saved for it. */
export function ChangeScreen({ masjidId, date, onSaved }: { masjidId: Uuid; date?: ServiceDate; onSaved: () => void }) {
  const query = useStoreQuery(`change:${masjidId}`, async (s) => {
    const masjid = await s.getMasjid(masjidId);
    return masjid && { masjid, times: await loadTimes(s, masjidId) };
  });
  if (query.status !== 'ready') return <Screen><QueryView query={query}>{() => null}</QueryView></Screen>;
  return query.data ? <Changes {...query.data} requested={date} onSaved={onSaved} /> : <MasjidNotFound />;
}

const issueKey = (i: Issue) => `${i.code} ${i.field}`;
const same = (a: DayChanges, b: DayChanges) => BOARD_ORDER.every((f) => a[f] === b[f]);

function Changes({ masjid, times, requested, onSaved }: { masjid: Masjid; times: MasjidTimes; requested?: ServiceDate; onSaved: () => void }) {
  const { t, list, formatDate, formatDay, formatTime } = useLocale();
  const store = useStore();
  const issueText = useIssueText();
  const name = useMasjidName()(masjid);
  const today = useToday(masjid.timezone);
  const [date] = useState(requested ?? today);
  const [before] = useState(() => times.changesOn(date));
  const [changes, setChanges] = useState(before);
  const [checked, setChecked] = useState(false);
  const [shownWarnings, setShownWarnings] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const usual = times.withChanges(date, {});
  const set = (field: Field, at: number | undefined) =>
    setChanges(({ [field]: _old, ...rest }) => {
      const now = timeOf(usual, field);
      // The masjid's own time typed again is no change. An estimate typed again is: it is now theirs for the day.
      return at === undefined || (now?.from.kind === 'confirmed' && now.at === at) ? rest : { ...rest, [field]: at };
    });

  const committed = draftFromResolved(times.withChanges(date, changes));
  const jumuah = usual.jumuah !== null;
  const order = BOARD_ORDER.filter((f) => jumuah || (f !== 'khutbah' && f !== 'jumuahSalah'));
  const { fajr, sunrise, dhuhr, asr, maghrib, isha } = committed.times;
  const { pad, open, dirty: typingDirty } = useNumberPad({
    times: committed.times, order, onSet: set, after: (field, minutes) => iqamaAfter(field, minutes, committed.times, date, masjid.timezone),
    context: { adhan: { fajr: committed.estimatedAdhans.includes('fajr') ? undefined : fajr, sunrise, dhuhr, asr, maghrib, isha } },
  });
  // What the day comes to with the time still on the pad, so a moved Iqama is seen before the Adhan is settled.
  const typing = pad && !pad.untouched && pad.preview !== undefined ? { ...changes, [pad.field]: pad.preview } : changes;
  const day = typing === changes ? times.withChanges(date, changes) : times.withChanges(date, typing);
  const draft = draftFromResolved(day);

  const { markSaved } = useLeaving(!same(before, changes) || typingDirty, onSaved);
  const { scroller, content, onViewport, cellRef, toTop } = useFieldInView(pad?.field ?? null);

  // Going back to the usual times needs no checking: they were there before.
  const onlyUndone = BOARD_ORDER.every((f) => changes[f] === undefined || changes[f] === before[f]);
  const already = new Set(usual.issues.map(issueKey));
  const found = onlyUndone ? [] : day.issues.filter((i) => i.field !== 'taraweeh');
  const errors = found.filter((i) => i.severity === 'block' && !isLeftOut(i, day));
  const warnings = found.filter((i) => isLeftOut(i, day) || (i.severity === 'warn' && !already.has(issueKey(i))));
  const signature = JSON.stringify([changes, warnings.map(issueKey)]);
  const warned = checked && errors.length === 0 && warnings.length > 0 && shownWarnings === signature;
  const text = (i: Issue) => (isLeftOut(i, day) ? t('notice.leftOut', { field: t(`field.${i.field as Field}`) }) : issueText(i));

  const save = async (accept: boolean) => {
    setChecked(true);
    if (errors.length > 0) return toTop();
    if (warnings.length > 0 && !(accept && shownWarnings === signature)) {
      setShownWarnings(signature);
      return toTop();
    }
    setSaving(true);
    try {
      await store.setOverrides(masjid.id, date, Object.fromEntries(BOARD_ORDER.map((f) => [f, changes[f] ?? null])));
      AccessibilityInfo.announceForAccessibility(t('change.saved', { date: formatDate(date) }));
      markSaved();
    } catch {
      showFailure(t, 'save');
    } finally {
      setSaving(false);
    }
  };

  /** What a change to an Adhan does to the Iqama after it. */
  const iqamaNote = (p: Prayer) => {
    if (typing[p] === undefined || typing[`${p}Iqama`] !== undefined || !usual.iqama[p]) return null;
    const field = t(`field.${p}Iqama`);
    const iqama = day.iqama[p];
    if (!iqama) return t('notice.leftOut', { field });
    return t(iqama.at === usual.iqama[p].at ? 'change.iqama.stays' : 'change.iqama.moves', { field, time: formatTime(iqama.at) });
  };
  const notes = (fields: Field[]) => {
    const lines = fields.flatMap((field) => {
      const now = timeOf(usual, field);
      const prayer = PRAYERS.find((p) => p === field);
      const note = prayer && iqamaNote(prayer);
      if (typing[field] === undefined) return [];
      return [
        <View key={field} style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: spacing.sm }}>
          <AppText variant="label" tone="muted" style={{ flexShrink: 1 }}>
            {t('estimate.fields', { fields: t(`field.${field}`), what: now ? list([t('change.usual', { time: formatTime(now.at) }), isGuess(now) && t('time.estimate')]) : t('change.usual.none') })}
          </AppText>
          {changes[field] !== undefined && pad?.field !== field && (
            <Button
              variant="secondary" compact title={t('change.usual.use')} accessibilityLabel={t('change.usual.useFor', { field: t(`field.${field}`) })}
              onPress={() => set(field, undefined)}
            />
          )}
          {note && <AppText variant="label" accessibilityLiveRegion="polite" style={{ width: '100%' }}>{note}</AppText>}
        </View>,
      ];
    });
    return lines.length > 0 ? <View style={{ gap: spacing.xs }}>{lines}</View> : null;
  };

  return (
    <Screen
      scrollRef={scroller} onViewport={onViewport}
      footer={<Button title={t('change.save')} loading={saving} onPress={() => save(false)} />}
      dock={pad && (
        <NumberPad pad={pad} date={date} estimated={false} gap={gapFor(pad.field, { ...draft.times, [pad.field]: pad.preview }, date, masjid.timezone)} />
      )}
    >
      <Stack.Screen options={{ title: pad ? formatDay(date) : t('change.day') }} />
      <View ref={content} collapsable={false} style={{ gap: spacing.lg }}>
        {!pad && (
          <View style={{ gap: spacing.xs }}>
            <AppText variant="heading" accessibilityLabel={formatDate(date)}>{formatDay(date)}</AppText>
            <AppText variant="label" tone="muted">{name}</AppText>
            <AppText variant="label">{t('change.body', { date: formatDate(date) })}</AppText>
          </View>
        )}
        {!pad && checked && errors.length > 0 && (
          <Notice tone="danger" title={t('editor.errors', { count: errors.length })}>
            {errors.map((i) => <AppText key={issueKey(i)} variant="label">{text(i)}</AppText>)}
          </Notice>
        )}
        {!pad && warned && (
          <Notice tone="warning" title={t('editor.warnings', { count: warnings.length })}>
            {warnings.map((i) => <AppText key={issueKey(i)} variant="label">{text(i)}</AppText>)}
            <Button variant="secondary" title={t('editor.saveAnyway')} onPress={() => save(true)} style={{ marginTop: spacing.sm }} />
          </Notice>
        )}
        <TimesForm
          draft={draft} timezone={masjid.timezone} issues={checked ? errors : []} jumuah={jumuah} notes={notes}
          guessed={(field) => isGuess(timeOf(day, field))}
          active={pad && { field: pad.field, typing: pad.untouched ? undefined : pad.text }}
          onOpen={open} cellRef={cellRef}
        />
        {!pad && BOARD_ORDER.some((f) => changes[f] !== undefined) && (
          <Button
            variant="secondary" compact title={t('change.usual.all')} style={{ alignSelf: 'flex-start' }}
            onPress={() => setChanges((c) => (c.taraweeh === undefined ? {} : { taraweeh: c.taraweeh }))}
          />
        )}
      </View>
    </Screen>
  );
}
