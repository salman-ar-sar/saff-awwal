import { useMemo, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { showFailure } from '@/components/dialogs';
import { ListRow } from '@/components/list-row';
import { Sheet } from '@/components/sheet';
import type { ServiceDate, UserCalcChoices } from '@/core/types';
import type { Masjid, StoredDay } from '@/data/contract';
import { useStore, useStoreQuery } from '@/hooks/store-provider';
import { useLocale } from '@/i18n';
import { loadTimes } from '@/services/resolved-days';

import { fillSaved, savedWithoutIqama, type Missing } from './fill';
import { Gaps } from './gaps';

/** For a month that was saved without its Iqamas. One such day is not worth a row: it can be confirmed on Home. */
export function FillSavedIqamas({ masjid, history, today }: { masjid: Masjid; history: StoredDay[]; today: ServiceDate }) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const query = useStoreQuery(`fill-iqama:${masjid.id}`, async (s) => ({ times: await loadTimes(s, masjid.id), choices: await s.calcChoices(masjid.id) }));
  const data = query.status === 'ready' ? query.data : null;
  const missing = useMemo(() => (data ? savedWithoutIqama(history, data.times, today) : []), [data, history, today]);
  if (!data || missing.length < 2) return null;
  return (
    <>
      <Card divided>
        <ListRow title={t('monthly.iqama.missing', { count: missing.length })} detail={t('dates.iqama.fill')} onPress={() => setOpen(true)} />
      </Card>
      {open && <FillSheet masjid={masjid} history={history} missing={missing} choices={data.choices} onClose={() => setOpen(false)} />}
    </>
  );
}

function FillSheet({ masjid, history, missing, choices, onClose }: {
  masjid: Masjid; history: StoredDay[]; missing: Missing[]; choices: UserCalcChoices; onClose: () => void;
}) {
  const { t, list, formatDay } = useLocale();
  const store = useStore();
  const [busy, setBusy] = useState(false);
  const { days, ready, look } = useMemo(() => fillSaved(missing, history, masjid, choices), [missing, history, masjid, choices]);
  const save = async () => {
    setBusy(true);
    try {
      await store.saveDays(masjid.id, days);
      AccessibilityInfo.announceForAccessibility(t('monthly.iqama.confirmed', { count: days.length }));
      onClose();
    } catch {
      showFailure(t, 'action');
      setBusy(false);
    }
  };
  const [first, last] = [ready[0], ready[ready.length - 1]];
  return (
    <Sheet visible title={t('dates.iqama.title')} onClose={onClose} locked={busy}>
      {first && last && (
        <>
          <AppText>{t('dates.iqama.body', { first: formatDay(first.date), last: formatDay(last.date) })}</AppText>
          <Gaps days={ready} />
        </>
      )}
      {look.length > 0 && (
        <AppText variant="label" tone="warning">
          {t('dates.iqama.look', { count: look.length })}{look.length <= 5 && ` ${list(look.map((d) => formatDay(d.date)))}`}
        </AppText>
      )}
      {days.length > 0 && <Button title={t('monthly.iqama.confirm', { count: days.length })} loading={busy} onPress={save} />}
    </Sheet>
  );
}
