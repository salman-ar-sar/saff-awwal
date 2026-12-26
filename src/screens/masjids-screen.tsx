import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { Carpet } from '@/components/carpet';
import { ChoiceList } from '@/components/choice-list';
import { showFailure } from '@/components/dialogs';
import { ErrorText } from '@/components/error-text';
import { IconButton } from '@/components/icon-button';
import { ListRow } from '@/components/list-row';
import { QueryView } from '@/components/query-view';
import { LightLine } from '@/components/saff-row';
import { Screen } from '@/components/screen';
import { Sheet } from '@/components/sheet';
import { Touch } from '@/components/touch';
import type { Uuid } from '@/core/types';
import type { Masjid } from '@/data/contract';
import { afterDrawn } from '@/hooks/after-drawn';
import { useStore, useStoreQuery } from '@/hooks/store-provider';
import { useMasjidName } from '@/hooks/use-masjid-name';
import { useLocale } from '@/i18n';
import { continuous, radius, spacing } from '@/theme';

export function MasjidsScreen() {
  const { t, list } = useLocale();
  const masjidName = useMasjidName();
  const store = useStore();
  const [sheet, setSheet] = useState<{ kind: 'actions' | 'delete'; masjid: Masjid } | null>(null);
  const query = useStoreQuery('masjids+active', async (s) => {
    const [masjids, settings] = await Promise.all([s.listMasjids(), s.settings()]);
    return { masjids, activeId: settings.activeMasjidId };
  });
  const close = () => setSheet(null);

  return (
    <Screen title={t('masjids.title')}>
      <Stack.Screen options={{ headerRight: () => <IconButton icon="add" look="header" label={t('masjids.add')} onPress={() => router.push('/masjid/new')} /> }} />
      <QueryView query={query}>
        {({ masjids, activeId }) => {
          const active = masjids.find((m) => m.id === activeId);
          const others = masjids.filter((m) => m.id !== activeId);
          const place = (m: Masjid) => list([m.city, m.country]);
          const more = (m: Masjid) => t('masjids.more', { name: masjidName(m) });
          return (
            <>
              {active && <ActiveMasjid masjid={active} place={place(active)} moreLabel={more(active)} onMore={() => setSheet({ kind: 'actions', masjid: active })} />}
              {others.length > 0 && (
                <Card divided>
                  {others.map((m) => (
                    <View key={m.id} style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.xs, paddingStart: spacing.lg, paddingEnd: spacing.xs, paddingVertical: 13 }}>
                      <View style={{ flexGrow: 1, flexShrink: 1, flexBasis: 150 }}>
                        <AppText variant="bodyStrong">{masjidName(m)}</AppText>
                        {!!place(m) && <AppText variant="label" tone="muted">{place(m)}</AppText>}
                      </View>
                      <Button
                        variant="secondary" compact title={t('masjids.use')} accessibilityLabel={t('masjids.action.for', { action: t('masjids.use'), name: masjidName(m) })}
                        onPress={() => void store.setActive(m.id).catch(() => showFailure(t, 'action'))}
                      />
                      <IconButton icon="more" label={more(m)} onPress={() => setSheet({ kind: 'actions', masjid: m })} />
                    </View>
                  ))}
                </Card>
              )}
              {masjids.length === 0 ? <Button title={t('masjids.add')} onPress={() => router.push('/masjid/new')} />
                : <Button variant="secondary" icon="add" title={t('masjids.addAnother')} onPress={() => router.push('/masjid/new')} />}
              {sheet?.kind === 'actions' && (
                <ActionsSheet masjid={sheet.masjid} onDelete={() => setSheet({ kind: 'delete', masjid: sheet.masjid })} onClose={close} />
              )}
              {sheet?.kind === 'delete' && (
                <DeleteSheet
                  masjid={sheet.masjid}
                  others={masjids.filter((m) => m.id !== sheet.masjid.id)}
                  isActive={sheet.masjid.id === activeId}
                  onClose={close}
                />
              )}
            </>
          );
        }}
      </QueryView>
    </Screen>
  );
}

/** The one on Today, on its own piece of carpet, which opens its details. */
function ActiveMasjid({ masjid, place, moreLabel, onMore }: { masjid: Masjid; place: string; moreLabel: string; onMore: () => void }) {
  const { t, list } = useLocale();
  const masjidName = useMasjidName();
  const showing = place ? t('masjids.showingFrom', { place }) : t('masjids.showing');
  return (
    <Carpet style={[{ borderRadius: radius.lg, overflow: 'hidden' }, continuous]}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', paddingEnd: spacing.xs }}>
        <Touch
          accessibilityRole="button" accessibilityLabel={list([masjidName(masjid), showing])} accessibilityHint={t('masjid.edit.title')} ink="onCarpet"
          onPress={() => router.push({ pathname: '/masjid/[id]/edit', params: { id: masjid.id } })}
          frame={{ flex: 1 }} style={{ paddingStart: 18, paddingTop: 18, paddingBottom: spacing.edge }} pressed={{ opacity: 0.7 }}
        >
          <AppText variant="lead" tone="onCarpet">{masjid.name}</AppText>
          {masjid.nameAr && <AppText arabic tone="onCarpet" style={{ alignSelf: 'flex-start' }}>{masjid.nameAr}</AppText>}
          <AppText variant="label" tone="onCarpetSoft" style={{ paddingTop: spacing.sm }}>
            {showing}
          </AppText>
        </Touch>
        <View style={{ paddingTop: spacing.sm }}><IconButton icon="more" look="onCarpet" label={moreLabel} onPress={onMore} /></View>
      </View>
      <LightLine />
    </Carpet>
  );
}

function ActionsSheet({ masjid, onDelete, onClose }: { masjid: Masjid; onDelete: () => void; onClose: () => void }) {
  const { t } = useLocale();
  const masjidName = useMasjidName();
  const open = (pathname: '/masjid/[id]/edit' | '/masjid/[id]/history' | '/masjid/[id]/estimates' | '/masjid/[id]/hijri' | '/masjid/[id]/iqama') => {
    onClose();
    router.push({ pathname, params: { id: masjid.id } });
  };
  return (
    <Sheet visible title={masjidName(masjid)} onClose={onClose}>
      <Card divided>
        <ListRow title={t('masjid.edit.title')} onPress={() => open('/masjid/[id]/edit')} />
        <ListRow title={t('masjids.dates')} onPress={() => open('/masjid/[id]/history')} />
        <ListRow title={t('estimates.title')} onPress={() => open('/masjid/[id]/estimates')} />
        <ListRow title={t('iqama.title')} onPress={() => open('/masjid/[id]/iqama')} />
        <ListRow title={t('hijri.title')} onPress={() => open('/masjid/[id]/hijri')} />
        <ListRow title={t('masjids.delete.confirm')} tone="danger" chevron={false} onPress={onDelete} />
      </Card>
    </Sheet>
  );
}

function DeleteSheet({ masjid, others, isActive, onClose }: { masjid: Masjid; others: Masjid[]; isActive: boolean; onClose: () => void }) {
  const { t } = useLocale();
  const masjidName = useMasjidName();
  const store = useStore();
  const [next, setNext] = useState<Uuid | null>(null);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const isLast = others.length === 0;
  const mustChoose = isActive && !isLast;

  const remove = async () => {
    if (mustChoose && next === null) return setTried(true);
    setBusy(true);
    try {
      await store.deleteMasjid(masjid.id, mustChoose ? next : null);
      onClose();
      if (isLast) afterDrawn(() => router.dismissTo('/')); // which is now the welcome screen
    } catch {
      setBusy(false);
      showFailure(t, 'delete');
    }
  };
  return (
    <Sheet visible title={t('masjids.delete.title', { name: masjidName(masjid) })} onClose={onClose} locked={busy}>
      <AppText>{t('masjids.delete.body')}</AppText>
      {isLast && <AppText>{t('masjids.delete.last')}</AppText>}
      {mustChoose && (
        <View style={{ gap: spacing.sm }}>
          <AppText variant="bodyStrong">{t('masjids.delete.next')}</AppText>
          <ChoiceList label={t('masjids.delete.next')} choices={others.map((m) => ({ value: m.id, label: masjidName(m), detail: m.city }))} value={next} onChange={setNext} />
          {tried && next === null && <ErrorText>{t('masjids.delete.nextRequired')}</ErrorText>}
        </View>
      )}
      <Button variant="danger" title={t('masjids.delete.confirm')} loading={busy} onPress={remove} />
      <Button variant="quiet" title={t('action.cancel')} disabled={busy} onPress={onClose} />
    </Sheet>
  );
}
