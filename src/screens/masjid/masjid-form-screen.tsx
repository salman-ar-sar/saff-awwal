import { useRef, useState } from 'react';
import { View, type ScrollViewInstance } from 'react-native';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { Chevron } from '@/components/chevron';
import { Icon } from '@/components/icon';
import { ListRow } from '@/components/list-row';
import { MasjidNotFound } from '@/components/masjid-not-found';
import { Notice } from '@/components/notice';
import { QueryView } from '@/components/query-view';
import { Screen } from '@/components/screen';
import { TextField } from '@/components/text-field';
import { Touch } from '@/components/touch';
import type { Uuid } from '@/core/types';
import type { Masjid } from '@/data/contract';
import { useStoreQuery } from '@/hooks/store-provider';
import { useLocale } from '@/i18n';
import { spacing, touch, useColors } from '@/theme';

import { CitySheet } from './city-sheet';
import { PasteSheet } from './paste-sheet';
import { TimezoneSheet } from './timezone-sheet';
import { useMasjidForm, type MasjidFormState } from './use-masjid-form';
import { zoneName } from './zone-name';

export function EditMasjidScreen({ masjidId, onSaved }: { masjidId: Uuid; onSaved: (id: Uuid) => void }) {
  const query = useStoreQuery(`masjid:${masjidId}`, (s) => s.getMasjid(masjidId));
  if (query.status !== 'ready') return <Screen><QueryView query={query}>{() => null}</QueryView></Screen>;
  return query.data ? <MasjidFormScreen masjid={query.data} onSaved={onSaved} /> : <MasjidNotFound />;
}

export function MasjidFormScreen({ masjid = null, onSaved }: { masjid?: Masjid | null; onSaved: (id: Uuid) => void }) {
  const { t, list } = useLocale();
  const form = useMasjidForm(masjid, onSaved);
  const { values, errors, patch, deviceZone } = form;
  const scroller = useRef<ScrollViewInstance>(null);
  const [sheet, setSheet] = useState<'zone' | 'city' | 'paste' | null>(null);
  const [showMore, setShowMore] = useState(false);
  // An error must never be hidden inside the closed section.
  const more = showMore || !!errors.latitude || !!errors.longitude;
  const close = () => setSheet(null);

  const save = async () => {
    if (!(await form.save())) scroller.current?.scrollTo({ y: 0, animated: true });
  };
  const problems = [
    errors.name && t('masjid.name.required'), errors.latitude && t('masjid.latitude.error'),
    errors.longitude && t('masjid.longitude.error'), errors.timezone && t('masjid.timezone.required'),
  ].filter((p): p is string => !!p);
  const region = form.town && form.town.city === values.city ? form.town.region : null;

  return (
    <Screen
      title={t(masjid ? 'masjid.edit.title' : 'masjid.add.title')} scrollRef={scroller}
      footer={<Button title={t(masjid ? 'action.save' : 'masjid.save.first')} loading={form.saving} onPress={save} />}
    >
      {problems.length > 0 && (
        <Notice tone="danger" title={t('editor.errors', { count: problems.length })}>
          {problems.map((p) => <AppText key={p} variant="label">{p}</AppText>)}
        </Notice>
      )}
      <Card divided>
        <TextField large label={t('masjid.name')} value={values.name} onChangeText={(name) => patch({ name })} error={errors.name && t('masjid.name.required')} autoCapitalize="words" />
        <PlaceRow city={values.city.trim()} around={list([region, values.country.trim()])} onPress={() => setSheet('city')} />
        <TimezoneRow value={values.timezone} error={errors.timezone ? t('masjid.timezone.required') : null} onPress={() => setSheet('zone')} />
        {/* The phone's zone is offered, not assumed: the masjid may be somewhere else. */}
        {values.timezone === null && deviceZone && (
          <ListRow
            title={t('masjid.timezone.device')} detail={deviceZone.replaceAll('_', ' ')} chevron={false}
            accessibilityLabel={`${t('masjid.timezone.device')}: ${deviceZone.replaceAll('_', ' ')}`}
            onPress={() => patch({ timezone: deviceZone })}
          />
        )}
      </Card>

      <ExactLocation form={form} onPaste={() => setSheet('paste')} />

      <View style={{ gap: spacing.md }}>
        <Card divided>
          <ListRow title={t('masjid.more')} accessibilityLabel={t('masjid.more')} detail={t('masjid.more.detail')} chevron={more ? 'up' : 'down'} onPress={() => setShowMore(!more)} />
        </Card>
        {more && (
          <>
            <TextField label={t('masjid.nameAr')} optional arabic value={values.nameAr} onChangeText={(nameAr) => patch({ nameAr })} />
            <TextField label={t('masjid.notes')} optional multiline value={values.notes} onChangeText={(notes) => patch({ notes })} />
            <TextField label={t('masjid.city')} optional value={values.city} onChangeText={(city) => patch({ city })} autoCapitalize="words" />
            <TextField label={t('masjid.country')} optional value={values.country} onChangeText={(country) => patch({ country })} autoCapitalize="words" />
            <TextField
              label={t('masjid.latitude')} optional hint={t('masjid.latitude.hint')} error={errors.latitude && t('masjid.latitude.error')} ltr
              value={values.latitude} onChangeText={(latitude) => patch({ latitude, locationSource: 'manual' })}
              keyboardType="numbers-and-punctuation" autoCorrect={false}
            />
            <TextField
              label={t('masjid.longitude')} optional hint={t('masjid.longitude.hint')} error={errors.longitude && t('masjid.longitude.error')} ltr
              value={values.longitude} onChangeText={(longitude) => patch({ longitude, locationSource: 'manual' })}
              keyboardType="numbers-and-punctuation" autoCorrect={false}
            />
          </>
        )}
      </View>

      {sheet === 'zone' && (
        <TimezoneSheet
          deviceZone={deviceZone}
          onClose={close}
          onPick={(timezone) => {
            patch({ timezone });
            close();
          }}
        />
      )}
      {sheet === 'city' && (
        <CitySheet
          onClose={close}
          onUseTyped={(text) => {
            close();
            form.useTyped(text);
          }}
          onPick={(city) => {
            close();
            form.chooseCity(city);
          }}
        />
      )}
      {sheet === 'paste' && (
        <PasteSheet
          read={form.readPaste}
          onClose={close}
          onUse={(point) => {
            close();
            form.applyPaste(point);
          }}
        />
      )}
    </Screen>
  );
}

/** Looks like the field above it, and opens the search. */
function PlaceRow({ city, around, onPress }: { city: string; around: string; onPress: () => void }) {
  const { t, list } = useLocale();
  const colors = useColors();
  return (
    <Touch
      accessibilityRole="button"
      accessibilityLabel={list([t('masjid.place'), city, around, t(city || around ? 'masjid.place.change' : 'masjid.place.search')])}
      onPress={onPress}
      style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: 10, minHeight: 66 }}
      pressed={{ backgroundColor: colors.sunken }}
    >
      <View style={{ flex: 1 }}>
        <AppText variant="caption" tone="muted">{t('masjid.place')}</AppText>
        {city ? (
          <AppText variant="heading" accessibilityRole="none" style={{ fontSize: 22, lineHeight: 30, fontWeight: '600' }}>{city}</AppText>
        ) : !around && (
          <AppText tone="muted" style={{ paddingVertical: 3 }}>{t('masjid.place.search')}</AppText>
        )}
        {!!around && <AppText variant="label" tone="muted">{around}</AppText>}
      </View>
      <Icon name="search" color={colors.textMuted} />
    </Touch>
  );
}

function TimezoneRow({ value, error, onPress }: { value: string | null; error: string | null; onPress: () => void }) {
  const { t, list } = useLocale();
  const colors = useColors();
  const name = value === null ? null : zoneName(value);
  return (
    <Touch
      accessibilityRole="button"
      accessibilityLabel={list([t('masjid.timezone'), value?.replaceAll('_', ' ') ?? t('masjid.timezone.choose'), error])}
      onPress={onPress}
      frame={error ? { boxShadow: `inset 0 0 0 2px ${colors.danger}` } : undefined}
      style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, minHeight: touch }}
      pressed={{ backgroundColor: colors.sunken }}
    >
      <View style={{ flex: 1 }}>
        <AppText variant="label" tone={name ? 'muted' : 'default'}>
          {name ? list([name.region, t('masjid.timezone.named', { place: name.city })]) : t('masjid.timezone.choose')}
        </AppText>
        {error && <AppText variant="label" tone="danger">{error}</AppText>}
      </View>
      <Chevron />
    </Touch>
  );
}

/** Optional: only estimates and Qibla need it. Coordinates themselves stay under More details. */
function ExactLocation({ form, onPaste }: { form: MasjidFormState; onPaste: () => void }) {
  const { t, list } = useLocale();
  const colors = useColors();
  const { location, values, hasLocation, mapsQuery } = form;
  const [changing, setChanging] = useState(false);
  const status = !hasLocation ? 'none' : form.pasted ? 'pasted' : location.state === 'found' ? 'found' : values.locationSource === 'city' ? 'city' : 'set';
  const exact = status !== 'none' && status !== 'city';
  const finding = location.state === 'finding';
  return (
    <View style={{ gap: 10 }}>
      <View style={{ gap: 2 }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: spacing.md }}>
          <AppText variant="section">{t('masjid.exact')}</AppText>
          <AppText variant="label" tone="muted">{t('common.optional')}</AppText>
        </View>
        {!exact && (
          <AppText variant="label" tone="muted" accessibilityLiveRegion="polite">
            {status === 'city' && form.town ? t('masjid.location.cityNamed', { town: form.town.label }) : t(`masjid.location.${status}`)}
          </AppText>
        )}
      </View>
      {exact && (
        <Card divided>
          <Touch
            accessibilityRole="button"
            accessibilityLabel={list([t('masjid.location.done'), t(`masjid.location.${status}`), t('masjid.timezone.change')])}
            accessibilityState={{ expanded: changing }}
            onPress={() => setChanging(!changing)}
            style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, minHeight: 76 }}
            pressed={{ backgroundColor: colors.sunken }}
          >
            <View style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accent }}>
              <Icon name="check" color={colors.onAccent} />
            </View>
            <View style={{ flex: 1 }}>
              <AppText variant="bodyStrong">{t('masjid.location.done')}</AppText>
              <AppText variant="label" tone="muted">{t(`masjid.location.${status}`)}</AppText>
            </View>
            <Chevron direction={changing ? 'up' : 'down'} />
          </Touch>
        </Card>
      )}
      {(!exact || changing) && (
        <Card divided>
          <ListRow
            icon="pin" title={t('masjid.maps.find')} detail={mapsQuery ? t('masjid.maps.hint', { query: mapsQuery }) : null}
            accessibilityLabel={t('masjid.maps.find')} accessibilityHint={mapsQuery ? t('masjid.maps.hint', { query: mapsQuery }) : undefined}
            chevron={false} onPress={form.findInMaps}
          />
          <ListRow
            icon="locate" title={t('masjid.location.gps')} detail={t('masjid.location.gps.hint')} busy={finding}
            accessibilityLabel={t(finding ? 'masjid.location.finding' : 'masjid.location.gps')} accessibilityHint={t('masjid.location.gps.hint')}
            chevron={false} onPress={() => !finding && void location.find()}
          />
          <ListRow icon="paste" title={t('masjid.paste.open')} chevron={false}
            onPress={() => {
              setChanging(false);
              onPaste();
            }}
          />
        </Card>
      )}
      {form.mapsProblem && <Notice tone="warning">{t(`masjid.maps.${form.mapsProblem}`)}</Notice>}
      {(location.state === 'denied' || location.state === 'failed') && <Notice tone="warning">{t(`masjid.location.${location.state}`)}</Notice>}
    </View>
  );
}
