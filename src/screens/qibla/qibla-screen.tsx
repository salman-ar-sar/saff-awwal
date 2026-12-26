import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Platform, Vibration, View } from 'react-native';
import { cancelAnimation, Easing, useSharedValue, withTiming } from 'react-native-reanimated';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Carpet } from '@/components/carpet';
import { EmptyState } from '@/components/empty-state';
import { Icon } from '@/components/icon';
import { Notice } from '@/components/notice';
import { QueryView } from '@/components/query-view';
import { Screen } from '@/components/screen';
import { declination, qiblaBearing, signedTurn, specialPoint } from '@/core/qibla';
import type { Masjid } from '@/data/contract';
import { useStoreQuery } from '@/hooks/store-provider';
import { useMasjidName } from '@/hooks/use-masjid-name';
import { useReduceMotion } from '@/hooks/use-reduce-motion';
import { useScreenActive } from '@/hooks/use-screen-active';
import { useLocale } from '@/i18n';
import { continuous, radius, spacing, useColors } from '@/theme';

import { compassPoint, isFacing, litInRow } from './compass';
import { Dial, HandDial } from './dial';
import { MotionCompass } from './motion-compass';
import { useCompass } from './use-compass';

/** From the masjid in use, which the store lists first. The phone's own position is never asked for. */
export function QiblaScreen() {
  const { t } = useLocale();
  const query = useStoreQuery('masjids', (s) => s.listMasjids());
  return (
    <Screen tab title={t('qibla.title')}>
      <QueryView query={query}>
        {([masjid]) => (masjid ? <FromMasjid key={`${masjid.id} ${masjid.latitude} ${masjid.longitude}`} masjid={masjid} /> : (
          <EmptyState title={t('qibla.noMasjid')}>
            <Button title={t('qibla.noMasjid.action')} onPress={() => router.push('/masjid/new')} />
          </EmptyState>
        ))}
      </QueryView>
    </Screen>
  );
}

function FromMasjid({ masjid }: { masjid: Masjid }) {
  const { t } = useLocale();
  const name = useMasjidName()(masjid);
  const { latitude, longitude } = masjid;
  if (latitude === null || longitude === null) {
    return (
      <EmptyState title={t('qibla.noLocation.title', { name })} body={t('qibla.noLocation.body')}>
        <Button title={t('qibla.noLocation.action')} onPress={() => router.push({ pathname: '/masjid/[id]/edit', params: { id: masjid.id } })} />
      </EmptyState>
    );
  }
  const special = specialPoint(latitude, longitude);
  if (special) return <EmptyState title={t('qibla.from', { name })} body={t(`qibla.${special}`)} />;
  return <Direction name={name} latitude={latitude} longitude={longitude} bearing={qiblaBearing(latitude, longitude)!} />;
}

const SPOKEN_AGAIN_AFTER = 5000; // ms

function Direction({ name, latitude, longitude, bearing }: { name: string; latitude: number; longitude: number; bearing: number }) {
  const { t } = useLocale();
  const active = useScreenActive();
  const still = useReduceMotion() !== false;
  const [north] = useState(() => declination(latitude, longitude, Date.now()));
  const turn = useSharedValue(0);
  const target = useRef(0); // grows past 360 instead of jumping back, so the dial takes the short way round
  /** Whole steps to the right (or left, below 0): the words need not change with every tremor. */
  const [reading, setReading] = useState({ need: 0, facing: false });

  const onHeading = useCallback((magnetic: number) => {
    const heading = magnetic + north.degrees;
    const need = signedTurn(heading, bearing);
    setReading((before) => {
      const facing = isFacing(need, before.facing);
      const next = Math.sign(need || 1) * Math.max(5, Math.round(Math.abs(need) / 5) * 5);
      return before.facing === facing && before.need === next ? before : { need: next, facing };
    });
    const by = signedTurn(target.current, -heading);
    if (still && Math.abs(by) < 2) return;
    target.current += by;
    // Readings are not averaged: they stop when the phone does, and an average would stop short of the true heading.
    turn.set(still ? target.current : withTiming(target.current, { duration: 150, easing: Easing.linear }));
  }, [north, bearing, still, turn]);

  const compass = useCompass(active && !north.compassUnreliable, onHeading);
  useEffect(() => {
    if (!active) cancelAnimation(turn);
  }, [active, turn]);

  const retry = () => {
    target.current = turn.get(); // wherever the hand left it
    compass.retry();
  };

  const live = compass.state === 'live';
  // With a compass in doubt the app may point, but does not promise.
  const facing = live && reading.facing && !compass.low;
  const spokenAt = useRef(0);
  const words = t('qibla.facing');
  useEffect(() => {
    if (!facing || Date.now() - spokenAt.current < SPOKEN_AGAIN_AFTER) return;
    spokenAt.current = Date.now();
    AccessibilityInfo.announceForAccessibility(words);
    // iOS has only one length of vibration here, which is far from gentle.
    if (Platform.OS === 'android') Vibration.vibrate(25);
  }, [facing, words]);

  const degrees = Math.round(bearing) % 360;
  const direction = t('qibla.bearing', { degrees, point: t(`qibla.point.${compassPoint(bearing)}`) });
  const note = <AppText variant="label" tone="muted">{t('qibla.bearing.note', { name })}</AppText>;

  if (compass.state === 'none' || north.compassUnreliable) {
    return (
      <>
        <Panel name={name} title={direction}><HandDial turn={turn} bearing={bearing} /></Panel>
        <Notice title={t('qibla.none.title')}><AppText variant="label">{t('qibla.none.body')}</AppText></Notice>
        {!north.compassUnreliable && <Button variant="secondary" title={t('qibla.none.again')} onPress={retry} />}
        <View style={{ paddingHorizontal: spacing.lg }}>{note}</View>
      </>
    );
  }
  const status = !live ? t('qibla.finding')
    : facing ? words
      : reading.facing ? t('qibla.about')
        : t(reading.need > 0 ? 'qibla.turnRight' : 'qibla.turnLeft', { degrees: Math.abs(reading.need) });
  return (
    <>
      {compass.motion && <MotionCompass onHeading={compass.read} />}
      <Panel name={name} title={status} done={facing} below={direction}>
        <Dial turn={turn} bearing={bearing} lit={live ? litInRow(reading.need, facing) : 1} animate={!still} level />
      </Panel>
      {compass.low && <Notice tone="warning" title={t('qibla.low.title')}><AppText variant="label">{t('qibla.low.body')}</AppText></Notice>}
      {north.outOfDate && <Notice tone="warning">{t('qibla.outOfDate')}</Notice>}
      <View style={{ gap: spacing.md, paddingHorizontal: spacing.lg }}>
        <AppText variant="label">{t('qibla.hint')}</AppText>
        {!compass.low && <AppText variant="label" tone="muted">{t('qibla.hint.wrong')}</AppText>}
        {note}
      </View>
    </>
  );
}

/** A piece of the carpet, like the masjid in use on the Masjids screen. */
function Panel({ name, title, done = false, below, children }: { name: string; title: string; done?: boolean; below?: string; children: ReactNode }) {
  const { t } = useLocale();
  const colors = useColors();
  return (
    <Carpet style={[{ borderRadius: radius.lg, overflow: 'hidden', paddingHorizontal: spacing.lg, paddingVertical: spacing.edge, gap: spacing.lg }, continuous]}>
      <View style={{ alignItems: 'center', gap: spacing.xs }}>
        <AppText variant="label" tone="onCarpetSoft" style={{ textAlign: 'center' }}>{t('qibla.from', { name })}</AppText>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          {done && <Icon name="check" color={colors.onCarpet} />}
          <AppText variant="lead" tone="onCarpet" accessibilityRole="header" style={{ flexShrink: 1, textAlign: 'center' }}>{title}</AppText>
        </View>
      </View>
      {children}
      {below && <AppText variant="name" tone="onCarpetSoft" style={{ textAlign: 'center' }}>{below}</AppText>}
    </Carpet>
  );
}
