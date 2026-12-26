/** Everything the masjid form does. The screen only lays it out. */
import { getCalendars } from 'expo-localization';
import { usePreventRemove } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Alert, Linking } from 'react-native';

import { confirm, showFailure } from '@/components/dialogs';
import { citiesNamed, distanceKm, parsePastedLocation, plusCodeLocality, type City, type Point } from '@/core/place';
import type { Uuid } from '@/core/types';
import { isValid } from '@/core/zone';
import type { LocationSource, Masjid, MasjidDetails, MasjidStore } from '@/data/contract';
import { afterDrawn } from '@/hooks/after-drawn';
import { useStore } from '@/hooks/store-provider';
import { useLocationLookup } from '@/hooks/use-location-lookup';
import { useLocale } from '@/i18n';

import { blankForm, formFrom, parseCoordinate, readForm, type FormErrors, type FormValues } from './masjid-form';

/** Editing any of these makes a location reading that is still on its way out of date. */
const PLACE: (keyof FormValues)[] = ['latitude', 'longitude', 'locationSource', 'timezone', 'city', 'country'];
export type PasteProblem = 'shortLink' | 'needsCity' | 'unreadable';
export type PasteReading = { problem: PasteProblem } | (Point & { problem: null; from: { town: string; km: number } | null });

const coordinates = (latitude: number, longitude: number, locationSource: LocationSource): Partial<FormValues> => ({
  latitude: String(latitude), longitude: String(longitude), locationSource,
});

/** The dates to look at again when a masjid moves or changes zone: those holding an estimate. */
async function datesToReview(store: MasjidStore, before: Masjid, after: MasjidDetails) {
  const moved = before.timezone !== after.timezone || before.latitude !== after.latitude || before.longitude !== after.longitude;
  if (!moved) return [];
  const days = await store.history(before.id);
  return days.filter((d) => d.estimatedAdhans.length > 0 || d.fromEstimate || d.source === 'estimate_confirmed').map((d) => d.date);
}

export function useMasjidForm(masjid: Masjid | null, onSaved: (id: Uuid) => void) {
  const { t, language, list, formatDate } = useLocale();
  const store = useStore();
  const [initial] = useState(() => (masjid ? formFrom(masjid) : blankForm));
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<FormErrors>({});
  const [saving, setSaving] = useState(false);
  const [savedId, setSavedId] = useState<Uuid | null>(null);
  const [leaving, setLeaving] = useState(false);
  /** The town chosen here: where short plus codes are measured from, and what tells same names apart. */
  const [town, setTown] = useState<(Point & { city: string; region: string | null; label: string }) | null>(null);
  /** A village the list does not have, kept as the city even after a nearby town gives the location. */
  const [typed, setTyped] = useState<string | null>(null);
  const [pasted, setPasted] = useState(false);
  const [mapsProblem, setMapsProblem] = useState<'name' | 'failed' | null>(null);
  const lock = useRef(false);
  const [deviceZone] = useState(() => {
    const tz = getCalendars()[0]?.timeZone;
    return tz && isValid(tz) ? tz : null;
  });

  const update = (next: Partial<FormValues>) => {
    setValues((v) => ({ ...v, ...next }));
    // A corrected field stops complaining at once; the rest wait for the next save.
    setErrors((e) => Object.fromEntries(Object.entries(e).filter(([k]) => !(k in next))));
  };
  const location = useLocationLookup(({ latitude, longitude }) => {
    setPasted(false);
    // Five decimals is about a metre: plenty for prayer times.
    update({ latitude: latitude.toFixed(5), longitude: longitude.toFixed(5), locationSource: 'gps' });
  });
  const patch = (next: Partial<FormValues>) => {
    if (PLACE.some((k) => k in next)) {
      location.cancel();
      setPasted(false);
    }
    update(next);
  };

  const dirty = (Object.keys(initial) as (keyof FormValues)[]).some((k) => values[k] !== initial[k]);
  usePreventRemove(dirty && savedId === null && !leaving, ({ repeat }) =>
    confirm({
      title: t('editor.discard.title'), body: t('form.discard.body'), destructive: true,
      confirm: t('editor.discard.confirm'), cancel: t('editor.discard.stay'),
      onConfirm: () => {
        setLeaving(true);
        afterDrawn(repeat);
      },
    }),
  );
  useEffect(() => {
    if (savedId !== null) afterDrawn(() => onSaved(savedId));
  }, [savedId, onSaved]);

  /** Fills the place from a town. A location more exact than a town centre is only replaced if the user says so. */
  const chooseCity = (city: City) => {
    const arabic = language === 'ar';
    const name = city.matched ?? ((arabic && city.nameAr) || city.name);
    const region = (arabic && city.regionAr) || city.region;
    const country = (arabic && city.countryAr) || city.country;
    const kept = typed !== null && values.city === typed ? typed : name;
    const centre = coordinates(city.latitude, city.longitude, 'city');
    const exact = (values.latitude.trim() !== '' || values.longitude.trim() !== '') && values.locationSource !== 'city';
    setTown({ latitude: city.latitude, longitude: city.longitude, city: kept, region, label: list([name, region, country]) });
    patch({
      city: kept,
      country,
      // A zone this phone cannot use is left for the user to choose, never swapped for another.
      timezone: isValid(city.timezone) ? city.timezone : null,
      ...(!exact && centre),
    });
    if (exact) {
      confirm({
        title: t('masjid.replace.title'), body: t('masjid.replace.body', { city: name }),
        confirm: t('masjid.replace.confirm'), cancel: t('masjid.replace.keep'),
        onConfirm: () => patch(centre),
      });
    }
  };

  const useTyped = (text: string) => {
    setTyped(text);
    setTown(null);
    // A town centre chosen before belongs to another place; an exact location is the masjid's own.
    patch({ city: text, ...(values.locationSource === 'city' && { latitude: '', longitude: '', locationSource: null }) });
  };

  /** Where to measure a short plus code from: the town named beside it, else the town or location on the form. */
  const reference = (text: string): Point | null => {
    const latitude = parseCoordinate(values.latitude, 90);
    const longitude = parseCoordinate(values.longitude, 180);
    const here = town ?? (latitude === null || longitude === null ? null : { latitude, longitude });
    const locality = plusCodeLocality(text);
    const named = locality ? citiesNamed(locality) : [];
    if (named.length === 0) return here;
    if (!here) return named.length === 1 ? named[0]! : null;
    // Several towns share the name: the one nearest the form's place.
    const east = Math.cos((here.latitude * Math.PI) / 180);
    const far = (p: Point) => (p.latitude - here.latitude) ** 2 + ((p.longitude - here.longitude) * east) ** 2;
    return named.reduce((best, c) => (far(c) < far(best) ? c : best));
  };

  /** What a pasted text says, without using it yet. The distance is from the town chosen here, when there is one. */
  const readPaste = (text: string): PasteReading => {
    let found = parsePastedLocation(text);
    if (found?.kind === 'needs-city') found = parsePastedLocation(text, reference(text));
    if (found?.kind !== 'point') return { problem: found === null ? 'unreadable' : found.kind === 'short-link' ? 'shortLink' : 'needsCity' };
    const { latitude, longitude } = found;
    return { problem: null, latitude, longitude, from: town && { town: town.label, km: distanceKm(town, found) } };
  };
  const applyPaste = ({ latitude, longitude }: Point) => {
    patch(coordinates(latitude, longitude, 'maps'));
    setPasted(true);
  };

  /** The words Google Maps is asked for. Empty until the masjid has a name. */
  const mapsQuery = values.name.trim() && [values.name.trim(), values.city.trim()].filter(Boolean).join(', ');
  const findInMaps = async () => {
    if (!mapsQuery) return setMapsProblem('name');
    setMapsProblem(null);
    const query = encodeURIComponent(mapsQuery);
    try {
      await Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${query}`);
    } catch {
      setMapsProblem('failed');
    }
  };

  /** False when something needs fixing first. */
  const save = async () => {
    // A ref, not state: a second press can arrive before the screen has redrawn.
    if (lock.current) return true;
    const { details, errors: found } = readForm(values);
    if (!details) {
      setErrors(found);
      return false;
    }
    lock.current = true;
    setSaving(true);
    location.cancel();
    try {
      const review = masjid ? await datesToReview(store, masjid, details) : [];
      const saved = masjid ? await store.updateMasjid(masjid.id, details) : await store.createMasjid(details);
      if (review.length > 0) {
        Alert.alert(
          t('masjid.review.title'), t('masjid.review.body', { dates: list(review.sort().map(formatDate)) }),
          [{ text: t('action.close') }],
        );
      }
      // Stays locked: the screen is on its way out.
      setSavedId(saved.id);
    } catch {
      lock.current = false;
      showFailure(t, 'save');
    } finally {
      setSaving(false);
    }
    return true;
  };

  const hasLocation = values.latitude.trim() !== '' && values.longitude.trim() !== '';
  return {
    values, errors, patch, deviceZone, saving, save,
    chooseCity, useTyped, town, readPaste, applyPaste, pasted, mapsQuery, findInMaps, mapsProblem, location, hasLocation,
  };
}
export type MasjidFormState = ReturnType<typeof useMasjidForm>;
