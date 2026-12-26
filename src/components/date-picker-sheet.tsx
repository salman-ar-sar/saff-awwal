import type { ServiceDate, Uuid } from '@/core/types';
import { useLocale } from '@/i18n';

import { MonthCalendar, useCalendarMargin } from './month-calendar';
import { Sheet } from './sheet';

export function DatePickerSheet({ masjidId, value, today, onPick, onClose }: {
  masjidId: Uuid;
  value: ServiceDate;
  today: ServiceDate;
  onPick: (date: ServiceDate) => void;
  onClose: () => void;
}) {
  const { t } = useLocale();
  const margin = useCalendarMargin();
  return (
    <Sheet visible title={t('calendar.title')} onClose={onClose} margin={margin}>
      <MonthCalendar masjidId={masjidId} start={value} selected={value} today={today} onPick={onPick} />
    </Sheet>
  );
}
