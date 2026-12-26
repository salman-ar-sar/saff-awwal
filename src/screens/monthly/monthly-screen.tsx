import { usePreventRemove } from 'expo-router';
import { useEffect, useRef, useState } from 'react';

import { confirm, showFailure } from '@/components/dialogs';
import { MasjidNotFound } from '@/components/masjid-not-found';
import { QueryView } from '@/components/query-view';
import { Screen } from '@/components/screen';
import type { BlockMonths } from '@/core/monthly';
import type { Uuid } from '@/core/types';
import type { Masjid } from '@/data/contract';
import { photoUri } from '@/data/photos';
import { readCells } from '@/data/timetable-reader';
import { useStoreQuery } from '@/hooks/store-provider';
import { useToday } from '@/hooks/use-today';
import { useLocale } from '@/i18n';
import { loadTimes, type MasjidTimes } from '@/services/resolved-days';

import { ColumnsStep } from './columns-step';
import type { Columns } from './draft';
import { MonthStep } from './month-step';
import { PhotosStep } from './photos-step';
import { ReviewStep } from './review-step';
import { secondLook } from './second-look';
import { useTimetable } from './use-timetable';
import { useMonthsTitle } from './words';

interface MonthlyScreenProps {
  masjidId: Uuid;
  /** Go straight on with the timetable that was started, if it can be opened. */
  resume: boolean;
  onManual: () => void;
  onDone: () => void;
}

/** From photos of a printed month to saved days: photos, month, columns, then every day. Only the last step can save. */
export function MonthlyScreen({ masjidId, ...props }: MonthlyScreenProps) {
  const query = useStoreQuery(`monthly:${masjidId}`, async (s) => {
    const masjid = await s.getMasjid(masjidId);
    return masjid && { masjid, times: await loadTimes(s, masjidId) };
  });
  if (query.status !== 'ready') return <Screen><QueryView query={query}>{() => null}</QueryView></Screen>;
  return query.data ? <Steps {...query.data} {...props} /> : <MasjidNotFound />;
}

function Steps({ masjid, times, resume, onManual, onDone }: Omit<MonthlyScreenProps, 'masjidId'> & { masjid: Masjid; times: MasjidTimes }) {
  const { t } = useLocale();
  const monthsTitle = useMonthsTitle();
  const today = useToday(masjid.timezone);
  const timetable = useTimetable(masjid.id);
  const { current, update } = timetable;
  const [opening, setOpening] = useState(resume);
  /** A step gone back to from a later one. */
  const [again, setAgain] = useState<'month' | 'columns' | null>(null);
  const reopen = timetable.resume;
  useEffect(() => {
    if (resume) void reopen().catch(() => undefined).finally(() => setOpening(false));
  }, [resume, reopen]);
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);
  usePreventRemove(again !== null, () => setAgain(null));

  if (opening) return <Screen><QueryView query={{ status: 'loading', retry: () => undefined }}>{() => null}</QueryView></Screen>;
  if (!current) return <PhotosStep masjidId={masjid.id} onRead={timetable.begin} onContinue={() => void reopen()} onManual={onManual} />;

  const { draft } = current;
  const { pages, month, months, columns } = draft;
  const uris = current.photos.map(photoUri);
  const photos = pages.map(({ width, height }, n) => ({ uri: uris[n]!, width, height }));

  if (month === null || again === 'month') {
    const setMonth = async (next: string, nextMonths?: BlockMonths) => {
      const change = async () => {
        await timetable.setMonth(next, nextMonths);
        setAgain(null);
      };
      // Dates typed by hand and days already saved belong to the month they were made for.
      if (month === null || (month === next && !months) || (Object.keys(draft.dates).length === 0 && draft.saved.length === 0)) return change();
      confirm({
        title: t('monthly.month.replace.title'), body: t('monthly.month.replace.body'), confirm: t('monthly.month.change'), cancel: t('action.cancel'),
        onConfirm: () => void change().catch(() => showFailure(t, 'save')),
      });
    };
    return <MonthStep pages={pages} photos={photos} month={month} months={months} times={times} today={today} onConfirm={setMonth} />;
  }

  if (!draft.confirmed || again === 'columns') {
    const confirmColumns = async (chosen: Columns, progress: Parameters<typeof secondLook>[4]) => {
      const looked = await secondLook(draft, month, chosen, (n, boxes) => readCells(uris[n]!, boxes, pages[n]!.digits), progress);
      if (!looked) return;
      update((d) => ({ ...d, pages: looked, columns: chosen, confirmed: true }));
      setAgain(null);
    };
    return (
      <ColumnsStep
        pages={pages} photos={photos} month={monthsTitle(draft)} columns={columns} onMonth={() => setAgain('month')}
        onChange={draft.confirmed ? undefined : (chosen) => update((d) => ({ ...d, columns: chosen }))}
        onConfirm={confirmColumns}
      />
    );
  }

  return (
    <ReviewStep
      // Other columns or another month are read from the start.
      key={`${current.importId} ${JSON.stringify(columns)}`}
      masjid={masjid} times={times} timetable={{ ...current, draft }} photos={photos} today={today} update={update}
      onColumns={() => setAgain('columns')} onMonth={() => setAgain('month')}
      onFinish={async () => {
        await timetable.drop();
        if (here.current) onDone(); // the user may have left while the days were being saved
      }}
    />
  );
}
