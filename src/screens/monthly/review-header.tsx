import type { ReactNode } from 'react';
import { View } from 'react-native';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Notice } from '@/components/notice';
import { PageTitle, showsPageTitle } from '@/components/screen';
import type { MethodId } from '@/core/calc';
import type { AdhanEvent, Issue, MasjidFacts, MonthlyScan, Prayer, WallMinutes } from '@/core/types';
import type { Photo } from '@/data/photos';
import { useLocale } from '@/i18n';
import { useIssueText } from '@/screens/editor/issue-text';
import { PhotoPreview } from '@/screens/scan/photo-view';
import { spacing } from '@/theme';

import type { TimetableDraft } from './draft';
import { PhotoRow } from './photo-parts';
import { IqamaOffer } from './iqama-offer';
import { sameKind, type CheckedDay, type Homeless, type IqamasFor } from './review';

/** A warning shared by this many days is answered once. */
const MANY = 3;

export interface EstimateOffer { event: AdhanEvent; count: number; method: string | null; busy: boolean; onPress: () => void }

/** What there is to know about the page as a whole, before its days. */
export function ReviewHeader({ title, name, ready, waiting, saved, photos, scan, draft, days, homeless, rules, estimates, follow, differs, iqamasFor, onIqamas, onColumns, onMonth, onAcceptAll, onForget, onRule }: {
  title: string;
  name: string;
  ready: number;
  waiting: number;
  /** Days saved since this screen opened. */
  saved: number;
  photos: readonly Photo[];
  scan: MonthlyScan;
  draft: TimetableDraft;
  days: readonly CheckedDay[];
  homeless: readonly Homeless[];
  rules: MasjidFacts['iqamaRules'];
  estimates: EstimateOffer[];
  /** Where the times match a published method. */
  follow: ReactNode;
  /** The method the masjid follows, where these times are not what it gives. */
  differs: string | null;
  iqamasFor: IqamasFor;
  /** Confirms the Iqamas that are not on the page for all its days, or takes them out again. */
  onIqamas: (on: boolean) => void;
  onColumns: () => void;
  onMonth: () => void;
  onAcceptAll: (like: Issue) => void;
  onForget: () => void;
  /** Null: no, thanks. */
  onRule: (prayer: Prayer, at: WallMinutes | null) => void;
}) {
  const { t, list, formatTime, formatDay } = useLocale();
  const issueText = useIssueText();
  const has = (...codes: string[]) => scan.issues.some((i) => codes.includes(i.code));
  const columnsInDoubt = [...new Set(scan.issues.flatMap((i) => (i.field && (i.code === 'not_this_prayer' || i.code === 'spans_unclear') ? [i.field] : [])))];

  const shared = new Map<string, { like: Issue; count: number }>();
  for (const day of days) for (const i of day.warnings) {
    const key = sameKind(i);
    if (key !== null) shared.set(key, { like: i, count: (shared.get(key)?.count ?? 0) + 1 });
  }
  const offers = scan.fixedIqama.flatMap(({ field, at }) => {
    const prayer = field.replace('Iqama', '') as Prayer, rule = rules[prayer];
    const settled = draft.answered.includes(prayer) || rule?.suggestionDismissedAt !== undefined || (rule?.kind === 'fixed' && rule.at === at);
    // One the user has corrected is not one time all month.
    const corrected = days.some((d) => d.cells.some((c) => c.field === field && c.typed && c.at !== at));
    return settled || corrected ? [] : [{ field, prayer, at }];
  });

  return (
    <View style={{ gap: spacing.lg, paddingBottom: spacing.sm }}>
      <View style={{ gap: spacing.xs }}>
        {showsPageTitle(false) ? <PageTitle title={title} /> : <AppText variant="heading" style={{ paddingTop: spacing.sm }}>{title}</AppText>}
        <AppText tone="muted">{name}</AppText>
      </View>
      {saved > 0 && <Notice title={t('monthly.saved', { count: saved })}>{t('monthly.saved.left')}</Notice>}
      <Notice tone={waiting > 0 ? 'warning' : 'info'} title={waiting > 0 ? t('monthly.review.waiting', { count: waiting }) : t('monthly.review.ready', { count: ready })}>
        <AppText variant="label">{t('monthly.review.compare')}</AppText>
      </Notice>
      {follow}
      {differs !== null && <Notice tone="warning">{t('follow.differs', { method: t(`method.${differs as MethodId}`) })}</Notice>}
      {photos.map((p, n) => <PhotoPreview key={p.uri} uri={p.uri} height={150} label={t('monthly.page', { page: n + 1 })} />)}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
        <Button compact variant="secondary" title={t('monthly.columns.change')} onPress={onColumns} />
        <Button compact variant="secondary" title={t('monthly.month.change')} onPress={onMonth} />
      </View>

      {has('weekdays_disagree') && (
        <Notice tone="warning" title={t('monthly.issue.weekdays.title')}>
          <AppText variant="label">{t('monthly.issue.weekdays.body', { month: title })}</AppText>
          <Button compact variant="secondary" title={t('monthly.month.change')} onPress={onMonth} style={{ alignSelf: 'flex-start', marginTop: spacing.sm }} />
        </Notice>
      )}
      {has('dates_unclear') && <Notice tone="warning" title={t('monthly.issue.dates.title')}>{t('monthly.issue.dates.body', { month: title })}</Notice>}
      {has('rows_missing') && <Notice tone="warning">{t('monthly.issue.rows')}</Notice>}
      {columnsInDoubt.length > 0 && (
        <Notice tone="warning" title={t('monthly.issue.columns.title')}>
          <AppText variant="label">{t('monthly.issue.columns.body', { fields: list(columnsInDoubt.map((f) => t(`field.${f}`))) })}</AppText>
          <Button compact variant="secondary" title={t('monthly.columns.change')} onPress={onColumns} style={{ alignSelf: 'flex-start', marginTop: spacing.sm }} />
        </Notice>
      )}
      {homeless.length > 0 && (
        <Notice tone="warning" title={t('monthly.homeless.title')}>
          <AppText variant="label">{t('monthly.homeless.body')}</AppText>
          {homeless.map(({ typed, date }, n) => (
            <AppText key={n} variant="label">{list([date && formatDay(date), t(`field.${typed.field}`), formatTime(typed.at!)])}</AppText>
          ))}
          <Button compact variant="secondary" title={t('monthly.homeless.forget')} onPress={onForget} style={{ alignSelf: 'flex-start', marginTop: spacing.sm }} />
        </Notice>
      )}
      {estimates.map(({ event, count, method, busy, onPress }) => {
        const prayer = t(`prayer.${event}`);
        return (
          <Notice key={event}>
            <AppText variant="label">{t('monthly.noTime', { field: t(`field.${event}`), count })}</AppText>
            <Button
              compact variant="secondary" loading={busy} onPress={onPress} style={{ alignSelf: 'flex-start', marginTop: spacing.sm }}
              title={method ? t('scan.estimate.method', { prayer, method: t(`method.${method as MethodId}`) }) : t('scan.estimate', { prayer })}
            />
          </Notice>
        );
      })}
      <IqamaOffer days={days} on={!!draft.iqamas} iqamasFor={iqamasFor} onChange={onIqamas} />
      {[...shared].filter(([, s]) => s.count >= MANY).map(([key, { like, count }]) => (
        <Notice key={key} tone="warning">
          <AppText variant="label">{issueText(like)}</AppText>
          <AppText variant="label">{t('monthly.shared', { count })}</AppText>
          <Button compact variant="secondary" title={t('monthly.day.accept')} onPress={() => onAcceptAll(like)} style={{ alignSelf: 'flex-start', marginTop: spacing.sm }} />
        </Notice>
      ))}
      {offers.map(({ field, prayer, at }) => {
        const time = formatTime(at);
        return (
          <Notice key={field}>
            <AppText>{t('monthly.fixed', { field: t(`field.${field}`), time })}</AppText>
            <AppText variant="label" tone="muted">{t('monthly.fixed.detail')}</AppText>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, paddingTop: spacing.sm }}>
              <Button compact variant="secondary" title={t('iqama.suggest.use', { time })} accessibilityLabel={list([t('iqama.suggest.use', { time }), t(`field.${field}`)])} onPress={() => onRule(prayer, at)} />
              <Button variant="quiet" title={t('iqama.suggest.dismiss')} onPress={() => onRule(prayer, null)} />
            </View>
          </Notice>
        );
      })}
      {scan.notes.map((note, n) => (
        <Notice key={n} title={t(note.about === 'jumuah' ? 'monthly.note.jumuah' : 'monthly.note.iqama')}>
          <PhotoRow photo={photos[note.page]!} box={note.box} label={t('monthly.note.photo')} />
          <AppText variant="label" selectable>{note.text}</AppText>
          <AppText variant="caption" tone="muted">{t('monthly.note.body')}</AppText>
        </Notice>
      ))}
    </View>
  );
}
