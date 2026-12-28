import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Platform, View } from 'react-native';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { ListRow } from '@/components/list-row';
import { MasjidNotFound } from '@/components/masjid-not-found';
import { Notice } from '@/components/notice';
import { QueryView } from '@/components/query-view';
import { Screen } from '@/components/screen';
import { readBoard } from '@/core/scan';
import type { ServiceDate, Uuid } from '@/core/types';
import { cropFirst } from '@/data/crop-first';
import { discardPhoto, readPhoto } from '@/data/photos';
import { useStoreQuery } from '@/hooks/store-provider';
import { useAnnounce } from '@/hooks/use-announce';
import { useLocale } from '@/i18n';
import { spacing, useColors } from '@/theme';

import { PhotoCrop } from './photo-crop';
import { PhotoPreview } from './photo-view';
import { keepScan } from './session';

type Problem = 'denied' | 'camera' | 'photo' | 'board';
type State = { step: 'choose' } | { step: 'ready'; uri: string } | { step: 'reading'; uri: string } | { step: 'failed'; problem: Problem; uri?: string };

const OPTIONS = { mediaTypes: 'images', quality: 1, allowsEditing: false, exif: false } as const;

/** From a photo to the editor. This screen saves nothing: what it reads is only ever a filled-in form. */
export function ScanScreen({ masjidId, date, first }: { masjidId: Uuid; date?: ServiceDate; first: boolean }) {
  const { t } = useLocale();
  const colors = useColors();
  const query = useStoreQuery(`masjid:${masjidId}`, (s) => s.getMasjid(masjidId));
  const [state, setState] = useState<State>({ step: 'choose' });
  const [cropping, setCropping] = useState(false);
  const shown = useRef(true);
  const reading = state.step === 'reading';
  useAnnounce(reading && t('scan.reading'));

  async function read(uri: string) {
    setState({ step: 'reading', uri });
    let result;
    try {
      result = await readPhoto(uri);
    } catch {
      discardPhoto(uri);
      if (shown.current) setState({ step: 'failed', problem: 'photo' });
      return;
    }
    // The original can hold where it was taken. Only the plain copy is kept.
    discardPhoto(uri);
    if (!shown.current) return discardPhoto(result.photo.uri);
    const board = readBoard(result.json);
    if (!board) return setState({ step: 'failed', problem: 'board', uri: result.photo.uri });
    const params = { id: masjidId, scan: keepScan({ board, photo: result.photo }), ...(date && { date }), ...(first && { first: '1' }) };
    router.replace({ pathname: '/masjid/[id]/timetable', params });
  }

  /** The photo on screen, which nothing else is using yet. */
  const waiting = state.step === 'ready' || state.step === 'failed' ? state.uri : undefined;
  const held = useRef(waiting);
  useEffect(() => {
    held.current = waiting;
  });
  const show = (uri: string, crop = false) => {
    if (waiting) discardPhoto(waiting);
    setCropping(crop);
    setState({ step: 'ready', uri });
  };
  useEffect(() => {
    shown.current = true;
    // Android may close the app while its camera is open, and hands the photo over when the app is back.
    if (Platform.OS === 'android') {
      void ImagePicker.getPendingResultAsync().then((found) => {
        const uri = found && 'assets' in found ? found.assets?.[0]?.uri : undefined;
        if (!uri || !shown.current) return;
        setState({ step: 'ready', uri });
        setCropping(cropFirst());
      }, () => undefined);
    }
    return () => {
      shown.current = false;
      if (held.current) discardPhoto(held.current);
    };
  }, []);

  async function choose(from: 'camera' | 'library') {
    try {
      if (from === 'camera' && !(await ImagePicker.requestCameraPermissionsAsync()).granted) return setState({ step: 'failed', problem: 'denied' });
      const picked = await (from === 'camera' ? ImagePicker.launchCameraAsync(OPTIONS) : ImagePicker.launchImageLibraryAsync(OPTIONS));
      const uri = picked.assets?.[0]?.uri;
      if (uri) show(uri, cropFirst());
    } catch {
      setState({ step: 'failed', problem: from === 'camera' ? 'camera' : 'photo' });
    }
  }

  if (query.status === 'ready' && !query.data) return <MasjidNotFound />;
  return (
    <Screen
      title={t('scan.title')}
      footer={
        state.step === 'ready' ? (
          <>
            <Button title={t('scan.read')} onPress={() => read(state.uri)} />
            <Button variant="secondary" title={t('crop.open')} onPress={() => setCropping(true)} />
          </>
        ) : (
          <>
            <Button title={t('scan.take')} disabled={reading} onPress={() => choose('camera')} />
            <Button variant="secondary" title={t('scan.choose')} disabled={reading} onPress={() => choose('library')} />
          </>
        )
      }
    >
      <QueryView query={query}>
        {() => (
          <View style={{ gap: spacing.lg }}>
            {state.step === 'failed' && (
              <Notice tone="warning" title={t(`scan.failed.${state.problem}.title`)}>
                <AppText variant="label">{t(`scan.failed.${state.problem}.body`)}</AppText>
                {state.problem === 'denied' && <Button variant="secondary" compact title={t('scan.openSettings')} onPress={() => void Linking.openSettings()} style={{ marginTop: spacing.sm }} />}
                {state.uri && <Button variant="secondary" compact title={t('crop.again')} onPress={() => setCropping(true)} style={{ marginTop: spacing.sm }} />}
                {state.problem === 'board' && (
                  <Button
                    variant="secondary" compact title={t('scan.manual')} style={{ marginTop: spacing.sm }}
                    onPress={() => router.replace({ pathname: '/masjid/[id]/timetable', params: { id: masjidId, ...(date && { date }), ...(first && { first: '1' }) } })}
                  />
                )}
              </Notice>
            )}
            {state.step !== 'choose' && state.uri && <PhotoPreview uri={state.uri} height={state.step === 'ready' ? 380 : 260} />}
            {cropping && waiting && <PhotoCrop uri={waiting} onDone={(part) => show(part)} onClose={() => setCropping(false)} />}
            {reading ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.md }}>
                <ActivityIndicator color={colors.accent} />
                <AppText>{t('scan.reading')}</AppText>
              </View>
            ) : state.step === 'ready' ? (
              <>
                <AppText variant="label" tone="muted">{t('crop.why')}</AppText>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
                  <Button compact variant="secondary" title={t('scan.take.again')} onPress={() => choose('camera')} />
                  <Button compact variant="secondary" title={t('scan.choose.another')} onPress={() => choose('library')} />
                </View>
              </>
            ) : (
              <>
                <AppText>{t('scan.body')}</AppText>
                <View style={{ gap: spacing.sm }}>
                  {(['scan.tip.frame', 'scan.tip.near', 'scan.tip.glare'] as const).map((tip) => <AppText key={tip} variant="label" tone="muted">{t(tip)}</AppText>)}
                </View>
                <AppText variant="label" tone="muted">{t('scan.private')}</AppText>
                <Card divided>
                  <ListRow
                    icon="dates" title={t('monthly.title')} detail={t('scan.monthly')}
                    onPress={() => router.replace({ pathname: '/masjid/[id]/monthly', params: { id: masjidId, ...(first && { first: '1' }) } })}
                  />
                </Card>
              </>
            )}
          </View>
        )}
      </QueryView>
    </Screen>
  );
}
