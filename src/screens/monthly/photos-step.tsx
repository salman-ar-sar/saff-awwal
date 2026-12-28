import * as ImagePicker from 'expo-image-picker';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Platform, View } from 'react-native';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { showFailure } from '@/components/dialogs';
import { Notice } from '@/components/notice';
import { Screen } from '@/components/screen';
import { guessColumns } from '@/core/monthly';
import type { Uuid } from '@/core/types';
import { cropFirst } from '@/data/crop-first';
import { discardPhoto } from '@/data/photos';
import { readPage, readsArabicDigits, type ReadPage } from '@/data/timetable-reader';
import { useAnnounce } from '@/hooks/use-announce';
import { useLocale } from '@/i18n';
import { PhotoCrop } from '@/screens/scan/photo-crop';
import { PhotoPreview } from '@/screens/scan/photo-view';
import { spacing, useColors } from '@/theme';

import { UnfinishedTimetable } from './unfinished';

interface Page { uri: string; read: ReadPage | null }
type Problem =
  | { kind: 'denied' | 'camera' | 'library' }
  /** With the pages it is about, counted from 1. They have been taken out. */
  | { kind: 'photo' | 'table' | 'digits' | 'arabic'; pages: number[] };

const OPTIONS = { mediaTypes: 'images', quality: 1, allowsEditing: false, exif: false } as const;

/** From one or more photos to their words. Nothing is kept until every page has been read. */
export function PhotosStep({ masjidId, onRead, onContinue, onManual }: {
  masjidId: Uuid;
  onRead: (pages: ReadPage[]) => Promise<void>;
  onContinue: () => void;
  onManual: () => void;
}) {
  const { t, list } = useLocale();
  const colors = useColors();
  const [pages, setPages] = useState<Page[]>([]);
  const [reading, setReading] = useState<{ page: number; of: number } | null>(null);
  const [problems, setProblems] = useState<Problem[]>([]);
  /** Photos to crop, one after the other. */
  const [toCrop, setToCrop] = useState<string[]>([]);
  const cropping = toCrop[0];
  const run = useRef(0);
  /** The reader cannot be stopped, so the next page waits for one that was cancelled. */
  const busy = useRef<Promise<unknown>>(Promise.resolve());
  const held = useRef<Page[]>([]);
  useEffect(() => {
    held.current = pages;
  });
  useAnnounce(reading && t('monthly.reading', { page: reading.page, count: reading.of }));

  const add = (uris: string[]) => {
    setProblems([]);
    setPages((p) => [...p, ...uris.map((uri) => ({ uri, read: null }))]);
    if (cropFirst()) setToCrop(uris);
  };
  useEffect(() => {
    let here = true;
    // Android may close the app while its camera is open, and hands the photo over when the app is back.
    if (Platform.OS === 'android') {
      void ImagePicker.getPendingResultAsync().then((found) => {
        const uris = found && 'assets' in found ? (found.assets ?? []).map((a) => a.uri) : [];
        if (here && uris.length) add(uris);
      }, () => undefined);
    }
    return () => {
      here = false;
      run.current = -1;
      for (const p of held.current) discardPhoto(p.uri); // the ones that were kept have moved by now
    };
  }, []);

  async function choose(from: 'camera' | 'library') {
    try {
      if (from === 'camera' && !(await ImagePicker.requestCameraPermissionsAsync()).granted) return setProblems([{ kind: 'denied' }]);
      const picked = await (from === 'camera'
        ? ImagePicker.launchCameraAsync(OPTIONS)
        : ImagePicker.launchImageLibraryAsync({ ...OPTIONS, allowsMultipleSelection: true, orderedSelection: true }));
      const uris = (picked.assets ?? []).map((a) => a.uri);
      if (uris.length) add(uris);
    } catch {
      setProblems([{ kind: from }]);
    }
  }

  async function read() {
    const mine = ++run.current;
    const cancelled = () => run.current !== mine;
    const done = [...pages];
    const failed: number[] = [];
    setProblems([]);
    for (const [n, page] of done.entries()) {
      if (page.read) continue;
      setReading({ page: n + 1, of: done.length });
      await busy.current;
      if (cancelled()) return;
      const job = readPage(page.uri);
      busy.current = job.catch(() => undefined);
      try {
        const result = await job;
        if (cancelled()) return discardPhoto(result.photo.uri);
        // The original can hold where it was taken. Only the plain copy is used from here.
        discardPhoto(page.uri);
        done[n] = { uri: result.photo.uri, read: result };
        setPages([...done]);
      } catch {
        if (cancelled()) return;
        failed.push(n);
      }
    }
    const whole = done.flatMap((p, n) => (p.read ? [{ n, text: p.read.text }] : []));
    const { issues } = guessColumns(whole.map((p) => p.text));
    const about = (code: string) => [...new Set(issues.filter((i) => i.code === code).map((i) => whole[i.page ?? 0]!.n))];
    const [digits, table] = [about('unsupported_digits'), about('no_table')];
    const found: Problem[] = [
      { kind: 'photo', pages: failed }, { kind: readsArabicDigits() ? 'digits' : 'arabic', pages: digits }, { kind: 'table', pages: table },
    ].flatMap((p) => (p.pages.length ? [{ ...p, pages: p.pages.map((n) => n + 1) } as Problem] : []));
    const bad = new Set([...failed, ...digits, ...table]);
    const good = done.filter((_, n) => !bad.has(n));
    for (const n of bad) discardPhoto(done[n]!.uri);
    setPages(good);
    if (found.length) {
      setProblems(found);
      return setReading(null);
    }
    try {
      await onRead(good.map((p) => p.read!));
    } catch {
      showFailure(t, 'save');
      if (!cancelled()) setReading(null);
    }
  }

  const cancel = () => {
    run.current++;
    setReading(null);
  };
  const remove = (n: number) => {
    discardPhoto(pages[n]!.uri);
    setPages(pages.filter((_, i) => i !== n));
  };
  const crop = (part: string) => {
    discardPhoto(cropping!);
    setPages(pages.map((p) => (p.uri === cropping ? { uri: part, read: null } : p)));
    nextCrop();
  };
  const nextCrop = () => setToCrop((uris) => uris.slice(1));
  const allRead = pages.length > 0 && pages.every((p) => p.read);

  return (
    <Screen
      title={t('monthly.title')}
      footer={reading ? <Button variant="secondary" title={t('action.cancel')} onPress={cancel} /> : pages.length > 0 ? (
        <Button title={allRead ? t('monthly.next') : t('monthly.read', { count: pages.length })} onPress={read} />
      ) : (
        <>
          <Button title={t('scan.take')} onPress={() => choose('camera')} />
          <Button variant="secondary" title={t('monthly.choose')} onPress={() => choose('library')} />
        </>
      )}
    >
      <View style={{ gap: spacing.lg }}>
        {problems.map((p) => (
          <Notice key={p.kind} tone="warning" title={t(`monthly.failed.${p.kind}.title`)}>
            {'pages' in p && <AppText variant="label">{list(p.pages.map((page) => t('monthly.page', { page })))}</AppText>}
            <AppText variant="label">{t(`monthly.failed.${p.kind}.body`)}</AppText>
            {p.kind === 'denied' && <Button variant="secondary" compact title={t('scan.openSettings')} onPress={() => void Linking.openSettings()} style={{ marginTop: spacing.sm }} />}
            {'pages' in p && pages.length === 0 && <Button variant="secondary" compact title={t('scan.manual')} onPress={onManual} style={{ marginTop: spacing.sm }} />}
          </Notice>
        ))}
        {reading && (
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.md }}>
            <ActivityIndicator color={colors.accent} />
            <AppText style={{ flexShrink: 1 }}>{t('monthly.reading', { page: reading.page, count: reading.of })}</AppText>
          </View>
        )}
        {pages.length === 0 ? (
          <>
            <UnfinishedTimetable masjidId={masjidId} onContinue={onContinue} />
            <AppText>{t('monthly.body')}</AppText>
            <View style={{ gap: spacing.sm }}>
              {(['monthly.tip.flat', 'monthly.tip.whole', 'monthly.tip.light'] as const).map((tip) => <AppText key={tip} variant="label" tone="muted">{t(tip)}</AppText>)}
            </View>
            <AppText variant="label" tone="muted">{t('monthly.private')}</AppText>
          </>
        ) : (
          <>
            {pages.map((p, n) => (
              <View key={p.uri} style={{ gap: spacing.xs }}>
                <PhotoPreview uri={p.uri} label={t('monthly.page', { page: n + 1 })} />
                {!reading && (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm, paddingTop: spacing.xs }}>
                    <AppText variant="bodyStrong">{t('monthly.page', { page: n + 1 })}</AppText>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
                      <Button compact variant="secondary" title={t('crop.open')} accessibilityLabel={t('crop.open.label', { page: n + 1 })} onPress={() => setToCrop([p.uri])} />
                      <Button compact variant="danger" title={t('monthly.page.remove')} accessibilityLabel={t('monthly.page.remove.label', { page: n + 1 })} onPress={() => remove(n)} />
                    </View>
                  </View>
                )}
              </View>
            ))}
            {!reading && (
              <View style={{ gap: spacing.sm }}>
                <AppText variant="label" tone="muted">{t('crop.why')}</AppText>
                <AppText variant="label" tone="muted">{t('monthly.page.more')}</AppText>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
                  <Button compact variant="secondary" title={t('scan.take')} onPress={() => choose('camera')} />
                  <Button compact variant="secondary" title={t('monthly.choose')} onPress={() => choose('library')} />
                </View>
              </View>
            )}
          </>
        )}
      </View>
      {cropping && (
        <PhotoCrop
          uri={cropping} onDone={crop} onClose={nextCrop}
          label={pages.length > 1 ? t('monthly.page', { page: pages.findIndex((p) => p.uri === cropping) + 1 }) : undefined}
        />
      )}
    </Screen>
  );
}
