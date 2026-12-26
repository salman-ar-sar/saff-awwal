import { useState } from 'react';
import { AccessibilityInfo, View } from 'react-native';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { showFailure } from '@/components/dialogs';
import { ListRow } from '@/components/list-row';
import { Notice } from '@/components/notice';
import { Sheet } from '@/components/sheet';
import type { IqamaTarget, MasjidFacts, ServiceDate } from '@/core/types';
import { useStore } from '@/hooks/store-provider';
import { useLocale } from '@/i18n';
import { ADHANS } from '@/screens/editor/draft';
import { follow, type FollowOffer as Offer } from '@/services/follow';
import { spacing } from '@/theme';

/**
 * Every time matches a published method, so the app could work them out from now on. It shows how they differ, and
 * nothing changes until the user says yes.
 */
export function FollowOffer({ facts, offer, today, timetable = false, waiting = 0, onFollowed }: {
  facts: MasjidFacts;
  offer: Offer;
  today: ServiceDate;
  /** The times are on a timetable being checked, which would then not be saved. */
  timetable?: boolean;
  /** Its days that still need a look, and so were not compared. */
  waiting?: number;
  onFollowed?: () => void;
}) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const method = t(`method.${offer.match.method}`);
  return (
    <>
      {timetable ? (
        <Notice title={t('follow.found', { method })}>
          <AppText variant="label">{t('follow.found.body')}</AppText>
          <Button compact variant="secondary" title={t('follow.compare')} onPress={() => setOpen(true)} style={{ alignSelf: 'flex-start', marginTop: spacing.sm }} />
        </Notice>
      ) : (
        <Card divided><ListRow title={t('follow.found', { method })} detail={t('follow.compare')} onPress={() => setOpen(true)} /></Card>
      )}
      {open && <FollowSheet {...{ facts, offer, today, timetable, waiting, onFollowed }} onClose={() => setOpen(false)} />}
    </>
  );
}

function FollowSheet({ facts, offer, today, timetable, waiting, onFollowed, onClose }: {
  facts: MasjidFacts; offer: Offer; today: ServiceDate; timetable: boolean; waiting: number; onFollowed?: () => void; onClose: () => void;
}) {
  const { t, list, formatTime } = useLocale();
  const store = useStore();
  const [busy, setBusy] = useState(false);
  const { match, iqamas } = offer;
  const method = t(`method.${match.method}`);
  const steady = ADHANS.filter((e) => match.minutes[e] !== 0);
  const uneven = ADHANS.filter((e) => match.aMinuteOff[e] > 0);
  const nameOf = (target: IqamaTarget) => t(target === 'khutbah' || target === 'jumuahSalah' ? `field.${target}` : `prayer.${target}`);
  const rules = Object.entries(iqamas.rules) as [IqamaTarget, NonNullable<(typeof iqamas.rules)[IqamaTarget]>][];

  const save = async () => {
    setBusy(true);
    try {
      await follow(store, facts, offer, today);
      AccessibilityInfo.announceForAccessibility(t('follow.done', { method }));
      onClose();
      onFollowed?.();
    } catch {
      showFailure(t, 'save');
      setBusy(false);
    }
  };
  return (
    <Sheet visible size="full" title={t('follow.title')} onClose={onClose} locked={busy}>
      <View style={{ gap: spacing.xs }}>
        <AppText variant="bodyStrong">{method}</AppText>
        <AppText>{t(`follow.asr.${match.asr}`)}</AppText>
      </View>
      <Notice title={t('follow.compared', { count: match.dates })}>
        {steady.length + uneven.length === 0 && <AppText variant="label">{t('follow.exact')}</AppText>}
        {steady.map((e) => (
          <AppText key={e} variant="label">{t(match.minutes[e] > 0 ? 'follow.later' : 'follow.earlier', { prayer: t(`prayer.${e}`), count: Math.abs(match.minutes[e]) })}</AppText>
        ))}
        {steady.length > 0 && <AppText variant="label" tone="muted">{t('follow.steady')}</AppText>}
      </Notice>
      {uneven.length > 0 && (
        <Notice tone="warning" title={t('follow.uneven')}>
          <AppText variant="label">{t('follow.uneven.body')}</AppText>
          {uneven.map((e) => <AppText key={e} variant="label">{t('follow.uneven.days', { prayer: t(`prayer.${e}`), count: match.aMinuteOff[e] })}</AppText>)}
        </Notice>
      )}
      {match.others.length > 0 && <Notice tone="warning">{t('follow.others', { methods: list(match.others.map((m) => t(`method.${m}`))) })}</Notice>}
      {waiting > 0 && <Notice tone="warning">{t('follow.waiting', { count: waiting })}</Notice>}
      <Notice title={t('column.iqama')}>
        {rules.length + iqamas.changing.length === 0 && <AppText variant="label">{t('follow.iqama.none')}</AppText>}
        {rules.map(([target, rule]) => (
          <AppText key={target} variant="label">
            {rule.kind === 'fixed' ? t('monthly.iqama.fixed', { prayer: nameOf(target), time: formatTime(rule.at) })
              : t('monthly.iqama.gap', { prayer: nameOf(target), gap: t('time.gap', { count: String(rule.minutes) }) })}
          </AppText>
        ))}
        {rules.length > 0 && iqamas.others.length > 0 && <AppText variant="label" tone="muted">{t('follow.iqama.others')}</AppText>}
        {iqamas.changing.length > 0 && <AppText variant="label">{t('follow.iqama.changing', { prayers: list(iqamas.changing.map(nameOf)) })}</AppText>}
      </Notice>
      <AppText variant="label" tone="muted">{t(timetable ? 'follow.note.timetable' : 'follow.note')}</AppText>
      <Button title={t('follow.confirm')} loading={busy} onPress={save} />
      <Button variant="secondary" title={t(timetable ? 'follow.keep' : 'action.cancel')} disabled={busy} onPress={onClose} />
    </Sheet>
  );
}
