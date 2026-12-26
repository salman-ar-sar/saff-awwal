/// <reference types="jest" />
import { readBoard } from './index';

const hm = (h: number, m: number) => h * 60 + m;
const cell = (value: string | null, over: object = {}) => ({ value, status: value ? 'time' : 'blank', conf: 0.95, box: [0.5, 0.3, 0.1, 0.05], ...over });
/** The Insat board on 22 December 2026. */
const FIELDS = {
  'fajr.adhan': cell('5:20'), 'fajr.iqama': cell('5:45'), 'dhuhr.adhan': cell('12:29'), 'dhuhr.iqama': cell('12:49'),
  'asr.adhan': cell('3:45'), 'asr.iqama': cell('4:05'), 'maghrib.adhan': cell('6:12'), 'maghrib.iqama': cell('6:17'),
  'isha.adhan': cell('7:26'), 'isha.iqama': cell('7:46'), sunrise: cell('6:44'), jumuah: cell('1:05'), eid: cell('9:21'), taraweeh: cell('8:32'),
};
const board = (fields: object = {}, over: object = {}) =>
  readBoard(JSON.stringify({ found: true, fields: { ...FIELDS, ...fields }, date: { value: '2026-12-22', conf: 0.9 }, ...over }));

it('turns a board into times of the day, with Jumu’ah as the Khutbah', () => {
  expect(board()).toMatchObject({
    date: '2026-12-22', unclear: [], blank: [],
    times: {
      fajr: hm(5, 20), fajrIqama: hm(5, 45), sunrise: hm(6, 44), dhuhr: hm(12, 29), dhuhrIqama: hm(12, 49), asr: hm(15, 45), asrIqama: hm(16, 5),
      maghrib: hm(18, 12), maghribIqama: hm(18, 17), isha: hm(19, 26), ishaIqama: hm(19, 46), khutbah: hm(13, 5),
    },
  });
  expect(Object.keys(board()!.times)).toHaveLength(12); // Eid and Taraweeh are not times of an ordinary day
});

it('leaves anything unsure empty and says which', () => {
  const scan = board({
    'isha.iqama': cell('7:46', { conf: 0.74 }), 'asr.adhan': cell(null, { status: 'unreadable' }), 'fajr.iqama': cell(null, { status: 'missing', box: null }),
    'maghrib.iqama': cell('6:77'),
  })!;
  expect(scan.unclear).toEqual(['fajrIqama', 'asr', 'maghribIqama', 'ishaIqama']);
  for (const f of scan.unclear) expect(scan.times[f]).toBeUndefined();
  expect(scan.boxes.asr).toEqual({ x: 0.5, y: 0.3, w: 0.1, h: 0.05 });
  expect(scan.boxes.fajrIqama).toBeUndefined();
});

it('never turns a blank or a placeholder into a time', () => {
  const scan = board({ 'fajr.adhan': cell(null), jumuah: cell('0:09', { status: 'placeholder' }), sunrise: cell('0:00') })!;
  expect(scan.blank).toEqual(['fajr', 'khutbah']);
  expect(scan.unclear).toEqual(['sunrise']);
  expect(scan.times).not.toHaveProperty('fajr');
  expect(scan.times).not.toHaveProperty('khutbah');
  expect(scan.times).not.toHaveProperty('sunrise');
});

it('reads Isha after midnight as the same night, and leaves it to the user when that is not certain', () => {
  const summer = { 'fajr.adhan': cell('2:40'), 'fajr.iqama': cell('3:00'), sunrise: cell('4:40'), 'dhuhr.adhan': cell('1:10'), 'dhuhr.iqama': cell('1:30'),
    'asr.adhan': cell('5:30'), 'asr.iqama': cell('6:00'), 'maghrib.adhan': cell('9:40'), 'maghrib.iqama': cell('9:45') };
  expect(board({ ...summer, 'isha.adhan': cell('12:10'), 'isha.iqama': cell('12:20') })!.times).toMatchObject({ isha: hm(24, 10), ishaIqama: hm(24, 20) });
  const noFajr = board({ ...summer, 'fajr.adhan': cell(null), 'isha.adhan': cell('12:10'), 'maghrib.adhan': cell(null, { status: 'unreadable' }) })!;
  expect(noFajr.unclear).toContain('isha');
});

it('takes a date only when it was read clearly and exists', () => {
  expect(board({}, { date: { value: '2026-12-22', conf: 0.5 } })!.date).toBeNull();
  expect(board({}, { date: { value: '2026-02-30', conf: 0.9 } })!.date).toBeNull();
  expect(board({}, { date: { value: null, conf: 0 } })!.date).toBeNull();
  expect(board({}, { date: undefined })!.date).toBeNull();
});

it('says when there was no readable board', () => {
  const bad = cell(null, { status: 'unreadable' });
  expect(board(Object.fromEntries(Object.keys(FIELDS).slice(3).map((k) => [k, bad])))).toBeNull();
  for (const json of ['', 'null', '[]', '{}', '{"found":false,"fields":{}}', '{"found":true}', '{"found":true,"fields":{"sunrise":7}}']) expect(readBoard(json)).toBeNull();
});
