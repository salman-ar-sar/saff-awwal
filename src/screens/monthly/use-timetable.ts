import { useCallback, useEffect, useRef, useState } from 'react';

import type { BlockMonths } from '@/core/monthly';
import type { Uuid } from '@/core/types';
import { keepingPhoto } from '@/data/photos';
import type { ReadPage } from '@/data/timetable-reader';
import { showFailure } from '@/components/dialogs';
import { useStore } from '@/hooks/store-provider';
import { useLocale } from '@/i18n';

import { newDraft, readDraft, type TimetableDraft } from './draft';

/** A timetable being checked: its import in the database, the photos kept for it, and the draft. */
export interface Timetable { importId: Uuid; photos: string[]; draft: TimetableDraft }

/** Keeps every page, or none if `save` fails. */
function keepingPhotos<T>(uris: readonly string[], save: (names: string[]) => Promise<T>, names: string[] = []): Promise<T> {
  const [uri, ...rest] = uris;
  return uri === undefined ? save(names) : keepingPhoto(uri, (name) => keepingPhotos(rest, save, [...names, name]));
}

const sameMonths = (a: BlockMonths = {}, b: BlockMonths = {}) => {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...keys].every((k) => a[k] === b[k]);
};

/** Every change goes to the database at once, one write at a time, so closing the app loses nothing. */
export function useTimetable(masjidId: Uuid) {
  const store = useStore();
  const { t } = useLocale();
  const [current, setCurrent] = useState<Timetable | null>(null);
  const latest = useRef<Timetable | null>(null);
  const writing = useRef<Promise<void>>(Promise.resolve());
  const tell = useRef(t);
  useEffect(() => {
    tell.current = t;
  });

  const show = useCallback((next: Timetable | null) => {
    latest.current = next;
    setCurrent(next);
  }, []);

  /** The unfinished timetable, opened. False when there is none that can be. */
  const resume = useCallback(async () => {
    const found = await store.getDraft(masjidId);
    const draft = found && readDraft(found.payload, found.photos);
    if (found && draft) show({ importId: found.importId, photos: found.photos, draft });
    return !!draft;
  }, [store, masjidId, show]);

  const begin = async (pages: ReadPage[]) => {
    const draft = newDraft(pages.map(({ text, digits }) => ({ ...text, digits })));
    const next = await keepingPhotos(pages.map((p) => p.photo.uri), async (photos) => {
      const importId = await store.createImport(masjidId, 'monthly', null, photos);
      await store.saveDraft(importId, draft);
      return { importId, photos, draft };
    });
    show(next);
  };

  const update = (change: (draft: TimetableDraft) => TimetableDraft) => {
    const before = latest.current;
    if (!before) return;
    const next = { ...before, draft: change(before.draft) };
    show(next);
    writing.current = writing.current.then(async () => {
      if (latest.current !== next) return; // a newer change is already waiting, or the timetable is gone
      await store.saveDraft(next.importId, next.draft);
    }).catch(() => showFailure(tell.current, 'save'));
  };

  /** The import records the month the user confirmed, so another month is another import of the same photos. */
  const setMonth = async (month: string, months?: BlockMonths) => {
    const before = latest.current;
    if (!before || (before.draft.month === month && sameMonths(before.draft.months, months))) return;
    await writing.current;
    const { draft } = before;
    // Dates, estimates and warnings belong to the old month. Typed times belong to the page, and stay. The columns are
    // confirmed again, because other cells may need a second look.
    const { months: _before, ...rest } = draft;
    const next: TimetableDraft = { ...rest, month, ...(months && { months }), confirmed: false, dates: {}, accepted: {}, saved: [], typed: draft.typed.filter((x) => !x.estimated) };
    const importId = await store.createImport(masjidId, 'monthly', month, before.photos);
    await store.saveDraft(importId, next);
    show({ ...before, importId, draft: next });
    await store.deleteDraft(before.importId);
  };

  /** Forgets the draft. Its photos stay only for days saved from it. */
  const drop = async () => {
    const before = latest.current;
    if (!before) return;
    await writing.current;
    await store.deleteDraft(before.importId);
  };

  return { current, resume, begin, update, setMonth, drop };
}
