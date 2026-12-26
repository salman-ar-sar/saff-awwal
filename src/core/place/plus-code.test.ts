/// <reference types="jest" />
import { decodePlusCode, plusCodeKind, recoverPlusCode } from './plus-code';
import { DECODING, SHORT, VALIDITY } from './plus-code.vectors';

test.each(DECODING)('decodes %s', (code, _length, latLo, lngLo, latHi, lngHi) => {
  const area = decodePlusCode(code!)!;
  expect(area.latLo).toBeCloseTo(Number(latLo), 9);
  expect(area.lngLo).toBeCloseTo(Number(lngLo), 9);
  expect(area.latHi).toBeCloseTo(Number(latHi), 9);
  expect(area.lngHi).toBeCloseTo(Number(lngHi), 9);
});

test.each(VALIDITY)('tells what %s is', (code, valid, short, full) => {
  const kind = plusCodeKind(code!);
  expect(kind !== null).toBe(valid === 'true');
  expect(kind === 'short').toBe(short === 'true');
  expect(kind === 'full').toBe(full === 'true');
});

test.each(SHORT.filter((r) => r[4] !== 'S'))('recovers %s near %d, %d from %s', (full, lat, lng, short) => {
  const want = decodePlusCode(full!)!;
  const got = recoverPlusCode(short!, Number(lat), Number(lng))!;
  expect(got.latitude).toBeCloseTo((want.latLo + want.latHi) / 2, 9);
  expect(got.longitude).toBeCloseTo((want.lngLo + want.lngHi) / 2, 9);
});
