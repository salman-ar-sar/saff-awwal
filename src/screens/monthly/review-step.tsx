import { Stack } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, View, type FlatListInstance, type PressableInstance, type ViewInstance } from 'react-native';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { confirm, showFailure } from '@/components/dialogs';
import { MonthCalendar, useCalendarMargin } from '@/components/month-calendar';
import { Notice } from '@/components/notice';
import { Sheet } from '@/components/sheet';
import { parse } from '@/core/monthly';
import { isGuess } from '@/core/next';
import type { AdhanEvent, Issue, ServiceDate } from '@/core/types';
import { zone } from '@/core/zone';
import type { Masjid } from '@/data/contract';
import type { Photo } from '@/data/photos';
import { useStore } from '@/hooks/store-provider';
import { useMasjidName } from '@/hooks/use-masjid-name';
import { useLocale } from '@/i18n';
import type { Field } from '@/screens/editor/draft';
import { FollowOffer } from '@/screens/follow/follow-offer';
import { followOffer } from '@/services/follow';
import type { MasjidTimes } from '@/services/resolved-days';
import { spacing } from '@/theme';

import { DayCard } from './day-card';
import { DayPad, type PadControl } from './day-pad';
import type { TimetableDraft } from './draft';
import { checkDays, needsLook, printedDays, reviewDays, rowsBelow, saveDayOf, sameKind, signature, typeInto, unprinted, type CheckedDay, type ReviewDay } from './review';
import { ReviewHeader } from './review-header';
import { SaveSheet, type BeforeSaving } from './save-sheet';
import { ListStep } from './step';
import type { Timetable } from './use-timetable';
import { useMonthsTitle } from './words';

type Item = { kind: 'heading'; key: string; text: string } | { kind: 'day'; key: string; day: CheckedDay };

/** Every day of the page beside its photo. Days that need the user come first. Only the button at the bottom saves. */
export function ReviewStep({ masjid, times, timetable, photos, today, update, onColumns, onMonth, onFinish }: {
  masjid: Masjid;
  times: MasjidTimes;
  timetable: Timetable;
  photos: readonly Photo[];
  today: ServiceDate;
  update: (change: (draft: TimetableDraft) => TimetableDraft) => void;
  onColumns: () => void;
  onMonth: () => void;
  onFinish: () => Promise<void>;
}) {
  const { t, formatDay } = useLocale();
  const store = useStore();
  const monthsTitle = useMonthsTitle();
  const masjidName = useMasjidName();
  const calendarMargin = useCalendarMargin();
  const { draft, importId } = timetable;
  const month = draft.month!;

  const [scan] = useState(() => parse(draft.pages, month, draft.columns!, draft.months));
  const [kept] = useState(() => new Map<string, Issue[]>());
  const { iqamasFor } = times;
  const { days: rows, homeless } = useMemo(() => reviewDays(scan, draft, iqamasFor), [scan, draft, iqamasFor]);
  const days = useMemo(
    () => checkDays(rows, draft.accepted, { masjid, choices: times.facts.choices, history: times.facts.history }, kept),
    [rows, draft.accepted, masjid, times, kept],
  );
  const offer = useMemo(() => followOffer(times.facts, printedDays(days)), [times, days]);
  // Fixed when the screen opens: a day must not jump away while it is being put right.
  const [first] = useState(() => new Set(days.filter(needsLook).map((d) => d.key)));

  const [padFor, setPadFor] = useState<{ key: string; start: Field } | null>(null);
  const [field, setField] = useState<Field | null>(null);
  const [dating, setDating] = useState<string | null>(null);
  const [before, setBefore] = useState<(BeforeSaving & { days: CheckedDay[] }) | null>(null);
  const [busy, setBusy] = useState<'save' | AdhanEvent | null>(null);
  const [savedNow, setSavedNow] = useState(0);
  const pad = useRef<PadControl>(null);
  /** Tapped while the pad was still settling another day. */
  const wanted = useRef<{ key: string; start: Field } | null>(null);
  const { listRef, frameRef, cellRef, onScroll } = useInView(padFor && field && `${padFor.key} ${field}`);

  const left = days.filter((d) => d.state !== 'saved');
  const ready = left.filter((d) => d.state === 'ready');
  const waiting = left.filter((d) => d.state === 'look');
  const inOrder = [...left].sort((a, b) => (a.date ?? '9').localeCompare(b.date ?? '9'));
  const [top, rest] = [inOrder.filter((d) => first.has(d.key)), inOrder.filter((d) => !first.has(d.key))];
  const part = (key: string, text: string, own: CheckedDay[]): Item[] =>
    own.length ? [{ kind: 'heading', key, text }, ...own.map((day) => ({ kind: 'day' as const, key: day.key, day }))] : [];
  const items = [...part('first', t('monthly.review.first'), top), ...part('rest', t(top.length ? 'monthly.review.rest' : 'monthly.review.all'), rest)];

  const openCell = (key: string, start: Field) => {
    if (!padFor) setPadFor({ key, start });
    else if (padFor.key === key) pad.current?.open(start);
    else {
      wanted.current = { key, start };
      pad.current?.leave();
    }
  };
  const padClosed = () => {
    setPadFor(wanted.current);
    setField(null);
    wanted.current = null;
  };
  const padDay = padFor && days.find((d) => d.key === padFor.key);
  /** Only a Fajr that somebody read or typed can rule out a time after midnight. */
  const nextFajr = (day: CheckedDay) => {
    if (day.date === null) return null;
    const next = zone.addDays(day.date, 1);
    const cell = left.find((d) => d.date === next && !d.out)?.cells.find((c) => c.field === 'fajr');
    const at = cell?.at !== undefined && !cell.estimated ? cell.at : times.facts.history.find((d) => d.date === next && !d.estimatedAdhans.includes('fajr'))?.adhan.fajr;
    return at === undefined ? null : at + 1440;
  };

  const toggleOut = (key: string) => update((d) => ({ ...d, out: d.out.includes(key) ? d.out.filter((k) => k !== key) : [...d.out, key] }));
  const accept = (day: CheckedDay) => update((d) => ({ ...d, accepted: { ...d.accepted, [day.key]: [...(d.accepted[day.key] ?? []), ...day.warnings.map(signature)] } }));
  /** The same warning on every day that has it, such as a Khutbah before Dhuhr all month. */
  const acceptAll = (like: Issue) =>
    update((d) => ({
      ...d,
      accepted: { ...d.accepted, ...Object.fromEntries(days.flatMap((day) => {
        const own = day.warnings.filter((i) => sameKind(i) !== null && sameKind(i) === sameKind(like)).map(signature);
        return own.length ? [[day.key, [...(d.accepted[day.key] ?? []), ...own]]] : [];
      })) },
    }));
  /** An estimate is for one date only, so it goes when the date does. */
  const dateRows = (given: [ReviewDay, ServiceDate][]) => {
    const keys = new Set(given.map(([d]) => d.key));
    update((d) => ({ ...d, typed: d.typed.filter((x) => !(x.estimated && keys.has(x.row))), dates: { ...d.dates, ...Object.fromEntries(given.map(([day, date]) => [day.key, date])) } }));
  };

  const estimate = async (event: AdhanEvent, own: CheckedDay[]) => {
    setBusy(event);
    const found: [CheckedDay, number][] = [];
    try {
      for (const day of own) {
        // A guess for a saved date is worked out without it, which takes a moment. The screen must not stand still.
        await new Promise((next) => setTimeout(next, 0));
        const guess = times.guess(day.date!).adhan[event];
        if (guess && isGuess(guess) && guess.at >= 0) found.push([day, guess.at]);
      }
      update((d) => found.reduce((now, [day, at]) => typeInto(now, day, event, at, true), d));
    } catch {
      showFailure(t, 'action');
    } finally {
      setBusy(null);
    }
  };

  const finish = () => void onFinish().catch(() => showFailure(t, 'action'));
  const save = async (chosen: CheckedDay[], taken: ServiceDate[], choice: 'keep' | 'replace') => {
    const own = choice === 'keep' ? chosen.filter((d) => !taken.includes(d.date!)) : chosen;
    // A date that was free a moment ago and is not any more stops the save: nobody was asked about it.
    const input = own.map((d) => saveDayOf(d, importId, taken.includes(d.date!) ? 'replace' : 'stop'));
    if (input.some((d) => d === null)) return;
    setBusy('save');
    try {
      if (input.length) await store.saveDays(masjid.id, input.filter((d) => d !== null));
      const done = new Set(chosen.map((d) => d.key));
      update((d) => ({ ...d, saved: [...d.saved, ...done] }));
      setBefore(null);
      setSavedNow((n) => n + input.length);
      if (input.length) AccessibilityInfo.announceForAccessibility(t('monthly.saved', { count: input.length }));
      if (left.every((d) => done.has(d.key) || d.out)) finish();
    } catch {
      setBefore(null);
      showFailure(t, 'save');
    } finally {
      setBusy(null);
    }
  };
  const prepare = async () => {
    const dates = ready.map((d) => d.date!);
    setBusy('save');
    try {
      const taken = (await store.conflicts(masjid.id, dates)).map((c) => c.date);
      const changed = dates.filter((d) => Object.keys(times.changesOn(d)).length > 0);
      const gaps = ready.filter((d) => d.cells.some((c) => c.open)).map((d) => d.date!);
      if (taken.length + changed.length + gaps.length === 0) return await save(ready, [], 'keep');
      setBefore({ count: ready.length, taken, changed, gaps, days: ready });
    } catch {
      showFailure(t, 'action');
    } finally {
      setBusy(null);
    }
  };
  const discard = () =>
    confirm({
      title: t('monthly.discard.title'), body: t('monthly.discard.body'), destructive: true, confirm: t('monthly.discard'), cancel: t('action.cancel'), onConfirm: finish,
    });
  const datingDay = dating === null ? null : days.find((d) => d.key === dating) ?? null;

  return (
    <>
      <Stack.Screen options={{ title: padDay ? (padDay.date ? formatDay(padDay.date) : t('monthly.day.undated')) : t('monthly.title') }} />
      <ListStep<Item>
        listRef={listRef} frameRef={frameRef} onScroll={onScroll} scrollEventThrottle={64}
        data={items} keyExtractor={(i) => i.key} initialNumToRender={3} windowSize={7} maxToRenderPerBatch={4}
        ListHeaderComponent={
          <ReviewHeader
            title={monthsTitle(draft)} name={masjidName(masjid)} ready={ready.length} waiting={waiting.length} saved={savedNow}
            photos={photos} scan={scan} draft={draft} days={days} homeless={homeless} rules={times.facts.iqamaRules}
            estimates={unprinted(days).flatMap(({ event, days: own }) => {
              // Asked of one day only, to name the method, and of an unsaved one if there is any: that is quicker.
              const from = times.guess((own.find((d) => !times.isSaved(d.date!)) ?? own[0]!).date!).adhan[event];
              if (!from || !isGuess(from) || from.at < 0) return [];
              return [{ event, count: own.length, method: from.from.kind === 'calculated' ? times.fit.settings.method : null, busy: busy === event, onPress: () => void estimate(event, own) }];
            })}
            follow={offer && <FollowOffer facts={times.facts} offer={offer} today={today} timetable waiting={waiting.length} onFollowed={finish} />}
            differs={times.facts.follows !== null && !offer && ready.length > 0 ? times.facts.follows.method : null}
            iqamasFor={iqamasFor} onIqamas={(on) => update(({ iqamas: _before, ...d }) => ({ ...d, ...(on && { iqamas: true as const }) }))}
            onColumns={onColumns} onMonth={onMonth} onAcceptAll={acceptAll}
            onForget={() => update((d) => ({ ...d, typed: d.typed.filter((x) => !homeless.some((h) => h.typed === x)) }))}
            onRule={async (prayer, at) => {
              try {
                if (at !== null) await store.setIqamaRule(masjid.id, prayer, { kind: 'fixed', at });
                update((d) => ({ ...d, answered: [...d.answered, prayer] }));
              } catch {
                showFailure(t, 'save');
              }
            }}
          />
        }
        renderItem={({ item }) => {
          if (item.kind === 'heading') return <AppText variant="heading" style={{ paddingTop: spacing.md, paddingBottom: spacing.sm }}>{item.text}</AppText>;
          const { day } = item;
          const below = rowsBelow(days, day.key, draft.pages);
          return (
            <DayCard
              day={day} photo={photos[day.page]!} timezone={masjid.timezone} already={day.date !== null && times.isSaved(day.date)}
              active={padFor?.key === day.key ? field : null} cellRef={cellRef} onOpen={(f) => openCell(day.key, f)}
              onDate={() => setDating(day.key)} onOut={() => toggleOut(day.key)} onAccept={() => accept(day)}
              below={below.length} onBelow={() => dateRows(below.map((d, i) => [d, zone.addDays(day.date!, i + 1)]))}
            />
          );
        }}
        ListFooterComponent={<Button compact variant="danger" title={t('monthly.discard')} onPress={discard} style={{ alignSelf: 'flex-start' }} />}
        footer={ready.length > 0 || waiting.length > 0
          ? <Button title={t('monthly.save', { count: ready.length })} disabled={ready.length === 0} loading={busy === 'save'} onPress={() => void prepare()} />
          : <Button title={t('monthly.finish')} onPress={finish} />}
        dock={padDay && (
          <DayPad
            key={padDay.key} ref={pad} day={padDay} start={padFor.start} photo={photos[padDay.page]!} timezone={masjid.timezone} fallback={`${month}-01`}
            nextFajr={nextFajr(padDay)} onField={setField} onClosed={padClosed} onSet={(f, at) => update((d) => typeInto(d, padDay, f, at ?? null, false, days))}
          />
        )}
      />
      {before && <SaveSheet before={before} busy={busy === 'save'} onClose={() => setBefore(null)} onSave={(choice) => void save(before.days, before.taken, choice)} />}
      {datingDay && (
        <Sheet visible title={t('calendar.title')} onClose={() => setDating(null)} margin={calendarMargin}>
          <View style={{ gap: spacing.md }}>
            <Notice>{t('monthly.day.date.body')}</Notice>
            <MonthCalendar
              masjidId={masjid.id} start={datingDay.date ?? `${month}-01`} selected={datingDay.date} today={today}
              onPick={(date) => {
                dateRows([[datingDay, date]]);
                setDating(null);
              }}
            />
          </View>
        </Sheet>
      )}
    </>
  );
}

/** While the pad is up there is room for a day or so, so the time being filled in is kept in view. */
function useInView(active: string | null) {
  const listRef = useRef<FlatListInstance>(null);
  const frameRef = useRef<ViewInstance>(null);
  const cell = useRef<PressableInstance | null>(null);
  const offset = useRef(0);
  useEffect(() => {
    if (!active) return;
    // The pad takes its room first.
    const timer = setTimeout(() => {
      frameRef.current?.measureInWindow((_x, top, _w, room) => {
        cell.current?.measureInWindow((_cx, y, _cw, height) => {
          const over = y + height + spacing.md - (top + room), under = y - spacing.xxxl - top;
          const by = over > 0 ? over : under < 0 ? under : 0;
          if (by !== 0) listRef.current?.scrollToOffset({ offset: Math.max(0, offset.current + by), animated: true });
        });
      });
    }, 80);
    return () => clearTimeout(timer);
  }, [active]);
  return {
    listRef, frameRef,
    cellRef: (node: PressableInstance | null) => {
      cell.current = node;
    },
    onScroll: (e: { nativeEvent: { contentOffset: { y: number } } }) => {
      offset.current = e.nativeEvent.contentOffset.y;
    },
  };
}
