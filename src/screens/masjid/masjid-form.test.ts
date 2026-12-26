/// <reference types="jest" />
import { blankForm, formFrom, readForm } from './masjid-form';

const named = { ...blankForm, name: 'Noor', timezone: 'Asia/Kolkata' };

test('a name and a timezone are enough', () => {
  expect(readForm(named).details).toMatchObject({ name: 'Noor', latitude: null, longitude: null, locationSource: null });
  expect(readForm(blankForm).errors).toEqual({ name: true, timezone: true });
});

test('half a location is an error on the other half', () => {
  expect(readForm({ ...named, latitude: '11.6' }).errors).toEqual({ longitude: true });
  expect(readForm({ ...named, longitude: '75.5' }).errors).toEqual({ latitude: true });
  expect(readForm({ ...named, latitude: '91', longitude: '75.5' }).errors).toEqual({ latitude: true });
});

test('clearing both coordinates removes the location and its source', () => {
  expect(readForm({ ...named, locationSource: 'gps' }).details).toMatchObject({ latitude: null, locationSource: null });
});

test('a masjid with no location opens with empty fields', () => {
  const form = formFrom({ ...readForm(named).details!, latitude: null, longitude: null, locationSource: null });
  expect(form).toMatchObject({ latitude: '', longitude: '', locationSource: null });
});
