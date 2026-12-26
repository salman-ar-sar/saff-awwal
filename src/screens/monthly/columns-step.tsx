import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { AppText } from '@/components/app-text';
import { Badge } from '@/components/badge';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { ChoiceList } from '@/components/choice-list';
import { Notice } from '@/components/notice';
import { Screen } from '@/components/screen';
import { Sheet } from '@/components/sheet';
import { guessColumns, type ProposedColumn } from '@/core/monthly';
import type { Meaning } from '@/core/monthly/meaning';
import type { Photo } from '@/data/photos';
import { useAnnounce } from '@/hooks/use-announce';
import { useLocale } from '@/i18n';
import { ADHANS } from '@/screens/editor/draft';
import { spacing, useColors } from '@/theme';

import { hasTimes, MEANINGS, sameMeaning, type Columns, type DraftPage } from './draft';
import { PhotoColumn } from './photo-parts';
import { firstLook } from './second-look';

/** Below this the proposal is marked, so that it is looked at first. */
const UNSURE = 0.5;

/** What each column is. Nothing of the page is shown as times before the user has agreed to this. */
export function ColumnsStep({ pages, photos, month, columns: known, onChange, onConfirm, onMonth }: {
  pages: readonly DraftPage[];
  photos: readonly Photo[];
  /** Its name, or names. */
  month: string;
  columns: Columns | null;
  /** Told of every choice, so that it can be kept. */
  onChange?: (columns: Columns) => void;
  /** Reads the doubtful cells again. Rejects when that did not work. */
  onConfirm: (columns: Columns, progress: { onProgress: (done: number, of: number) => void; cancelled: () => boolean }) => Promise<void>;
  onMonth: () => void;
}) {
  const { t, list } = useLocale();
  const colors = useColors();
  const [proposed] = useState(() => guessColumns(firstLook(pages)).columns);
  const [columns, setColumns] = useState<Columns>(() => ({ ...Object.fromEntries(proposed.map((c) => [c.key, c.meaning])), ...known }));
  const [choosing, setChoosing] = useState<ProposedColumn | null>(null);
  const [reading, setReading] = useState<{ done: number; of: number } | null>(null);
  const [failed, setFailed] = useState(false);
  const run = useRef(0);
  useEffect(() => () => {
    run.current = -1;
  }, []);
  useAnnounce(reading !== null && t('monthly.looking'));

  const meaningName = (m: Meaning) => t(m === null ? 'monthly.leaveOut' : m === 'asrLater' ? 'monthly.asrLater' : `field.${m}`);
  const doubled = sameMeaning(columns);
  const used = Object.values(columns);
  const missing = ADHANS.filter((e) => !used.includes(e));
  const name = (c: ProposedColumn) => t('monthly.column', { number: proposed.filter((o) => o.key.split('.')[0] === c.key.split('.')[0]).indexOf(c) + 1 });
  const choose = (key: string, meaning: Meaning) => {
    const next = { ...columns, [key]: meaning };
    setColumns(next);
    onChange?.(next);
    setChoosing(null);
  };
  const go = async () => {
    const mine = ++run.current;
    const cancelled = () => run.current !== mine;
    setFailed(false);
    setReading({ done: 0, of: 0 });
    try {
      await onConfirm(columns, { onProgress: (done, of) => !cancelled() && setReading({ done, of }), cancelled });
    } catch {
      if (!cancelled()) setFailed(true);
    } finally {
      if (!cancelled()) setReading(null);
    }
  };
  const cancel = () => {
    run.current++;
    setReading(null);
  };

  return (
    <Screen
      title={t('monthly.columns.title')}
      footer={reading
        ? <Button variant="secondary" title={t('action.cancel')} onPress={cancel} />
        : <Button title={t('monthly.columns.confirm')} disabled={doubled.length > 0 || !hasTimes(columns)} onPress={go} />}
    >
      {reading ? (
        <View style={{ alignItems: 'center', gap: spacing.md, paddingVertical: spacing.xxl }}>
          <ActivityIndicator color={colors.accent} />
          <AppText style={{ textAlign: 'center' }}>{t('monthly.looking')}</AppText>
          {reading.of > 0 && <AppText variant="label" tone="muted" style={{ fontVariant: ['tabular-nums'] }}>{t('monthly.looking.progress', { done: reading.done, count: reading.of })}</AppText>}
        </View>
      ) : (
        <View style={{ gap: spacing.lg }}>
          <AppText>{t('monthly.columns.body')}</AppText>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm }}>
            <AppText variant="bodyStrong">{month}</AppText>
            <Button compact variant="secondary" title={t('monthly.month.change')} onPress={onMonth} />
          </View>
          {failed && <Notice tone="danger" title={t('monthly.looking.failed')}>{t('monthly.looking.failed.body')}</Notice>}
          {used.includes('asr') && used.includes('asrLater') && <Notice>{t('monthly.twoAsr')}</Notice>}
          {proposed.map((c) => {
            const meaning = columns[c.key] ?? null;
            const same = doubled.includes(c.key);
            const unsure = c.confidence < UNSURE && meaning === c.meaning;
            return (
              <Card key={c.key}>
                <View style={{ flexDirection: 'row', gap: spacing.lg }}>
                  <PhotoColumn photo={photos[c.page]!} box={c.box} label={t('monthly.column.photo', { column: name(c) })} />
                  <View style={{ flex: 1, gap: spacing.xs, alignItems: 'flex-start' }}>
                    <AppText variant="label" tone="muted">{photos.length > 1 ? list([name(c), t('monthly.page', { page: c.page + 1 })]) : name(c)}</AppText>
                    <AppText variant="heading" tone={same ? 'danger' : 'default'}>{meaningName(meaning)}</AppText>
                    {unsure && <View style={{ alignSelf: 'flex-start' }}><Badge tone="muted" label={t('monthly.column.unsure')} /></View>}
                    {same && <AppText variant="label" tone="danger">{t('monthly.column.same')}</AppText>}
                    {c.heading !== '' && <AppText variant="label" tone="muted">{t('monthly.column.heading', { text: c.heading })}</AppText>}
                    {/* As printed, so left to right. */}
                    <AppText variant="label" style={{ fontVariant: ['tabular-nums'], writingDirection: 'ltr' }}>{c.samples.join('   ')}</AppText>
                    <Button
                      variant="secondary" compact title={t('monthly.column.change')} style={{ marginTop: spacing.xs }}
                      accessibilityLabel={list([t('monthly.column.change'), name(c), meaningName(meaning), unsure && t('monthly.column.unsure')])}
                      onPress={() => setChoosing(c)}
                    />
                  </View>
                </View>
              </Card>
            );
          })}
          {missing.length > 0 && <Notice>{t('monthly.columns.missing', { fields: list(missing.map((e) => t(`field.${e}`))) })}</Notice>}
          {doubled.length > 0 && <Notice tone="danger">{t('monthly.columns.same')}</Notice>}
        </View>
      )}
      {choosing && (
        <Sheet visible title={name(choosing)} onClose={() => setChoosing(null)}>
          <ChoiceList<Exclude<Meaning, null> | 'none'>
            label={t('monthly.columns.title')} value={columns[choosing.key] ?? 'none'}
            choices={[
              ...MEANINGS.map((m) => ({ value: m, label: meaningName(m), detail: m === 'asrLater' ? t('monthly.asrLater.detail') : null })),
              { value: 'none', label: meaningName(null), detail: t('monthly.leaveOut.detail') },
            ]}
            onChange={(m) => choose(choosing.key, m === 'none' ? null : m)}
          />
        </Sheet>
      )}
    </Screen>
  );
}
