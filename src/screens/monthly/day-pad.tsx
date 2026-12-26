import { useEffect, useImperativeHandle, useState, type Ref } from 'react';

import type { ServiceDate, WallMinutes } from '@/core/types';
import type { Photo } from '@/data/photos';
import { useLocale } from '@/i18n';
import { gapFor, iqamaAfter, isAdhan, type Field } from '@/screens/editor/draft';
import { NumberPad } from '@/screens/editor/number-pad';
import { useNumberPad } from '@/screens/editor/use-number-pad';
import { PhotoStrip } from '@/screens/scan/photo-view';

import { dayDraft, type CheckedDay } from './review';

export interface PadControl {
  /** Settles what was typed and goes to another time of the same day. */
  open(field: Field): void;
  /** Settles what was typed and closes, or stays open with a question or a problem. */
  leave(): void;
}

/** The number pad for one day, with the printed time above it. */
export function DayPad({ day, start, photo, timezone, fallback, nextFajr, onSet, onField, onClosed, ref }: {
  day: CheckedDay;
  start: Field;
  photo: Photo;
  timezone: string;
  /** The date to go by while the row has none. */
  fallback: ServiceDate;
  nextFajr: WallMinutes | null;
  onSet: (field: Field, at: WallMinutes | undefined) => void;
  onField: (field: Field) => void;
  onClosed: () => void;
  ref: Ref<PadControl>;
}) {
  const { t } = useLocale();
  const date = day.date ?? fallback;
  const { times, estimatedAdhans } = dayDraft(day, date);
  // Next goes to the times still empty. Fixed when the pad opens, so that filling one in does not lose the place.
  const [order] = useState(() => day.cells.filter((c) => c.open || c.field === start).map((c) => c.field));
  const adhan = Object.fromEntries(Object.entries(times).filter(([f]) => isAdhan(f as Field) && !(estimatedAdhans as string[]).includes(f)));
  const { pad, open } = useNumberPad({ times, order, start, context: { adhan, nextFajr }, onSet, after: (f, minutes) => iqamaAfter(f, minutes, times, date, timezone) });
  useImperativeHandle(ref, () => ({ open, leave: () => pad?.goTo('close') }));
  const field = pad?.field ?? null;
  useEffect(() => {
    if (field) onField(field);
    else onClosed();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the field changes
  }, [field]);
  if (!pad) return null;
  const cell = day.cells.find((c) => c.field === pad.field)?.cell;
  return (
    <NumberPad
      pad={pad} date={date} estimated={isAdhan(pad.field) && estimatedAdhans.includes(pad.field)}
      gap={gapFor(pad.field, { ...times, [pad.field]: pad.preview }, date, timezone)}
      photo={cell && <PhotoStrip photo={photo} box={cell.box} label={t('monthly.strip', { field: t(`field.${pad.field}`) })} />}
    />
  );
}
