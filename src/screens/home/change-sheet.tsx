import { router } from 'expo-router';

import { Card } from '@/components/card';
import { ListRow } from '@/components/list-row';
import { Sheet } from '@/components/sheet';
import { hasTimes } from '@/core/next';
import type { ResolvedDay, Uuid } from '@/core/types';
import { useLocale } from '@/i18n';

interface ChangeProps { masjidId: Uuid; day: ResolvedDay; saved: boolean }

/** Two different things to want: the saved times are wrong, or this one day is different. */
export function ChangeRows({ masjidId, day, saved, onLeave }: ChangeProps & { onLeave?: () => void }) {
  const { t } = useLocale();
  const params = { id: masjidId, date: day.date };
  const guessed = !saved && hasTimes(day);
  return (
    <Card divided>
      <ListRow
        title={t(saved ? 'change.correct' : 'change.enter')} detail={t(saved ? 'change.correct.detail' : 'change.enter.detail')}
        onPress={() => {
          onLeave?.();
          router.push({ pathname: '/masjid/[id]/timetable', params: guessed ? { ...params, estimate: '1' } : params });
        }}
      />
      {hasTimes(day) && (
        <ListRow
          title={t('change.day')} detail={t('change.day.detail')}
          onPress={() => {
            onLeave?.();
            router.push({ pathname: '/masjid/[id]/change', params });
          }}
        />
      )}
    </Card>
  );
}

export function ChangeSheet({ onClose, ...props }: ChangeProps & { onClose: () => void }) {
  const { t, formatDay } = useLocale();
  return (
    <Sheet visible title={t('change.title', { date: formatDay(props.day.date) })} onClose={onClose}>
      <ChangeRows {...props} onLeave={onClose} />
    </Sheet>
  );
}
