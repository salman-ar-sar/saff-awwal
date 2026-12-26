/// <reference types="jest" />
import { parsePastedLocation, plusCodeLocality } from './parse';

const point = (latitude: number, longitude: number) => ({ kind: 'point', latitude, longitude });
const vadakara = point(11.608, 75.591);
const dms = point(11.608, 75.591);

test.each([
  '11.608, 75.591', '11.608,75.591', '11.608 75.591', ' (11.608, 75.591) ', '11.608000, 75.591000', '+11.608; +75.591',
  '١١٫٦٠٨، ٧٥٫٥٩١', '۱۱.۶۰۸, ۷۵.۵۹۱', '\u200E11.608, 75.591\u200F', '11.608° N, 75.591° E', '11.608 N 75.591 E',
  '75.591 E, 11.608 N',
  '11°36\'28.8"N 75°35\'27.6"E', '11°36′28.8″N, 75°35′27.6″E', 'N 11°36\'28.8" E 75°35\'27.6"', '11° 36.48\' N 75° 35.46\' E',
  'https://www.google.com/maps/@11.608,75.591,15z',
  'https://www.google.co.in/maps/place/Masjid/@11.1,75.1,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d11.608!4d75.591!16s',
  'https://www.google.com/maps/search/?api=1&query=11.608%2C75.591',
  'https://maps.google.com/?q=11.608,75.591', 'https://maps.google.com/maps?q=loc:11.608,75.591&z=17',
  'https://www.google.com/maps/search/11.608,+75.591', 'https://www.google.com/maps/place/11.608,75.591/@1.5,2.5,17z',
  'Masjid Noor\nhttps://www.google.com/maps/@11.608,75.591,15z',
  'geo:11.608,75.591', 'geo:11.608,75.591?z=17', 'geo:0,0?q=11.608,75.591(Masjid Noor)', 'geo:11.608,75.591;u=35',
])('reads %j', (text) => expect(parsePastedLocation(text)).toEqual(vadakara));

test('keeps the sign of southern and western places', () => {
  expect(parsePastedLocation('-33.8688, -151.2093')).toEqual(point(-33.8688, -151.2093));
  expect(parsePastedLocation('33°52\'07.7"S 151°12\'33.5"W')).toEqual(point(-33.868806, -151.209306));
  expect(parsePastedLocation('−33.8688, −151.2093')).toEqual(point(-33.8688, -151.2093));
  expect(dms).toEqual(vadakara);
});

test.each([
  '', 'Masjid Noor', '11.608', '11, 75', '11,608 75,591', '91.0, 75.5', '11.6, 181.0', '11.608, 75.591, 3.5',
  '11.608 N, 75.591 N', '11.608 N, 75.591', '-11.608 S, 75.591 E', '11°66\'N 75°35\'E', '11°36\'28.8" 75°35\'27.6"',
  'Flat 4.5, 12.5 km from town', 'https://example.com/?q=11.608,75.591', 'https://google.evil.com/maps/@11.6,75.5,1z',
  'https://www.google.com/maps/search/?api=1&query=Masjid+Noor%2C+Vadakara',
  'https://www.google.com/maps/dir/A/B/@11.6,75.5,10z', 'geo:0,0', 'geo:0,0?q=Masjid+Noor', 'geo:11.6,75.5;crs=moon',
  'https://www.google.com/maps/data=!3d11.6!4d75.5!3d12.6!4d76.5',
  'https://maps.google.com/?q=11.6,75.5 https://maps.google.com/?q=12.6,76.5',
  '7J4V0000+', '8FWC2300+G6', '7J3QJH5R+8F and 7J3QJH5R+9F',
])('gives up on %j rather than guess', (text) => expect(parsePastedLocation(text)).toBeNull());

test.each(['https://maps.app.goo.gl/AbCd123', 'Masjid Noor\nhttps://maps.app.goo.gl/AbCd123?g_st=ic', 'https://goo.gl/maps/xyz'])(
  'says %j is a short link it cannot open', (text) => expect(parsePastedLocation(text)).toEqual({ kind: 'short-link' }),
);

test('reads a full plus code, alone or inside an address', () => {
  // 8FVC2222+22 is one of the open-location-code vectors: the cell 47,8 to 47.000125,8.000125.
  expect(parsePastedLocation('8fvc2222+22')).toEqual(point(47.000063, 8.000063));
  expect(parsePastedLocation('Masjid Noor, 8FVC2222+22, Zurich\nhttps://maps.app.goo.gl/x')).toEqual(point(47.000063, 8.000063));
});

test('reads a short plus code only with a town to measure from', () => {
  expect(parsePastedLocation('9QCJ+2VX')).toEqual({ kind: 'needs-city' });
  expect(parsePastedLocation('9QCJ+2VX Abingdon', { latitude: 51.3701, longitude: -1.2178 })).toEqual(point(51.370113, -1.217766));
  expect(plusCodeLocality('JH5R+8F Vadakara, Kerala, India')).toBe('Vadakara');
  expect(plusCodeLocality('JH5R+8F, Vadakara')).toBe('Vadakara');
  expect(plusCodeLocality('JH5R+8F')).toBeNull();
});
