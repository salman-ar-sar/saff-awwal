import { act, fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import * as ImagePicker from 'expo-image-picker';
import { StyleSheet } from 'react-native';

import { discardPhoto } from '@/data/photos';
import { readCells, readPage, readsArabicDigits } from '@/data/timetable-reader';

import { appStore, day, details, dialogs, freshStore, NOW, phoneScreen, renderApp, typeDigits } from '../testing';
import { fixture, severalMonths } from './fixture';

jest.mock('@/data/app', () => ({ openAppStore: async () => jest.requireActual('../testing').appStore() }));
jest.mock('expo-localization', () => jest.requireActual('../testing').localizationMock());
jest.mock('@/data/photos', () => ({
  readPhoto: jest.fn(), discardPhoto: jest.fn(), photoUri: (name: string) => `file:///kept/${name}`,
  keepingPhoto: jest.fn((uri: string, save: (name: string) => Promise<unknown>) => save(`kept-${uri.split('/').at(-1)}`)),
}));
jest.mock('@/data/timetable-reader', () => ({ readPage: jest.fn(), readCells: jest.fn(), readsArabicDigits: jest.fn(() => true) }));
jest.mock('@/data/crop', () => ({
  uprightCopy: jest.fn(async () => ({ uri: 'file:///cache/upright.jpg', width: 1500, height: 2000 })), cropped: jest.fn(async () => 'file:///cache/part.jpg'),
}));
let mockCropFirst = false;
jest.mock('@/data/crop-first', () => ({ cropFirst: () => mockCropFirst, setCropFirst: jest.fn() }));
jest.mock('expo-image-picker', () => ({
  requestCameraPermissionsAsync: jest.fn(async () => ({ granted: true })), launchCameraAsync: jest.fn(), launchImageLibraryAsync: jest.fn(),
  getPendingResultAsync: jest.fn(async () => null),
}));

/** A real photo: no month on the page, two days to a row. */
const malayalam = fixture('malayalam_phone', 'malayalam');
/** Names January 2026, with one Dhuhr that is not clear and a few days to look at. */
const dulwich = fixture('dulwich.phone');

let id: string;
beforeEach(async () => {
  jest.spyOn(Date, 'now').mockReturnValue(NOW);
  jest.clearAllMocks();
  jest.mocked(readsArabicDigits).mockReturnValue(true);
  await freshStore();
  id = (await appStore().createMasjid(details())).id;
});
afterEach(async () => {
  jest.restoreAllMocks();
  await appStore().close();
});

/** For what is in the database. `waitFor` can return in the middle of its own `act` when its check is asynchronous. */
async function eventually(check: () => Promise<void>) {
  for (let n = 0; ; n++) {
    await act(async () => void (await jest.advanceTimersByTimeAsync(20)));
    try {
      return await check();
    } catch (e) {
      if (n > 60) throw e;
    }
  }
}
const picked = (...names: string[]) =>
  jest.mocked(ImagePicker.launchImageLibraryAsync).mockResolvedValue({ canceled: false, assets: names.map((n) => ({ uri: `file:///cache/${n}` })) } as never);
function pageIs({ text, readCells: again }: Pick<ReturnType<typeof fixture>, 'text' | 'readCells'>) {
  picked('raw.jpg');
  jest.mocked(readPage).mockResolvedValue({ text, digits: 'latin', photo: { uri: 'file:///cache/page.jpg', width: text.width, height: text.height } });
  jest.mocked(readCells).mockImplementation(async (_uri, boxes) => again(boxes));
}
const press = async (name: string | RegExp) => fireEvent.press(await screen.findByRole('button', { name }));
const open = (params = '') => renderApp(`/masjid/${id}/monthly${params}`);
async function read(page: ReturnType<typeof fixture>) {
  pageIs(page);
  await open();
  await press('Choose photos');
  await press('Read 1 page');
  await screen.findByText('Which month is it?');
}
async function toColumns() {
  await read(malayalam);
  await fireEvent.press(screen.getByRole('radio', { name: 'December 2026' }));
  await press('Next');
  await screen.findByText('Check the columns');
}
async function toReview() {
  await toColumns();
  await press('The columns are right');
  await screen.findByText('31 days ready to save');
}
async function toDulwich() {
  await read(dulwich);
  await press('Next');
  await press('The columns are right');
  await screen.findByText('Check these first');
}
/** Scrolls the list to its end, so that it draws every day. */
async function drawAll() {
  const list = screen.container.queryAll((n) => n.type === 'RCTScrollView' && !n.props.horizontal).at(-1)!;
  await fireEvent(list, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 393, height: 20000 } } });
  await fireEvent(list, 'contentSizeChange', 393, 20000);
  await fireEvent.scroll(list, { nativeEvent: { contentOffset: { x: 0, y: 1 }, contentSize: { width: 393, height: 20000 }, layoutMeasurement: { width: 393, height: 20000 } } });
}
/** Everything is saved, the draft is gone and the screen is left. */
async function finished() {
  await eventually(async () => expect(await appStore().getDraft(id)).toBeNull());
  await waitFor(() => expect(screen).toHavePathname('/'));
}
const saved = async () => (await appStore().history(id)).map((d) => d.date);

it('goes from a photo to saved days, asking at every step, and saves only at the last tap', async () => {
  await read(malayalam);
  // The page names no month, so none is chosen for the user.
  expect(screen.getByText('The page does not clearly name its month. Please choose it yourself.')).toBeOnTheScreen();
  for (const choice of screen.getAllByRole('radio')) expect(choice).not.toBeChecked();
  expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
  await fireEvent.press(screen.getByRole('radio', { name: 'December 2026' }));
  await press('Next');

  // No times before the columns are confirmed.
  expect(await screen.findByText('Check the columns')).toBeOnTheScreen();
  expect(screen.queryByText('31 days ready to save')).not.toBeOnTheScreen();
  expect(readCells).not.toHaveBeenCalled();
  expect(screen.getAllByText('Not sure').length).toBeGreaterThan(0);
  await press('The columns are right');

  expect(await screen.findByText('31 days ready to save')).toBeOnTheScreen();
  await drawAll();
  expect((await screen.findAllByText('These times are printed once for several days.', { includeHiddenElements: true })).length).toBeGreaterThan(0);
  expect(await saved()).toEqual([]);

  await press('Save 31 days');
  await eventually(async () => expect(await saved()).toHaveLength(31));
  const stored = await appStore().getDay(id, '2026-12-02');
  expect(stored).toMatchObject({ source: 'monthly_scan', photo: 'kept-page.jpg', estimatedAdhans: [] });
  expect(Object.values(stored!.adhan)).toEqual(malayalam.truth.rows['2026-12-02']!.slice(0, 6));
  await finished();
  expect(discardPhoto).toHaveBeenCalledWith('file:///cache/raw.jpg');
});

it('preselects a month the page names, but still asks', async () => {
  await read(dulwich);
  expect(screen.getByRole('radio', { name: /^January 2026/ })).toBeChecked();
  expect((await appStore().getDraft(id))!.month).toBeNull();
});

it('reads only the part a page was cropped to', async () => {
  pageIs(malayalam);
  await open();
  await press('Choose photos');
  await press('Crop page 1');
  await fireEvent(await screen.findByTestId('crop'), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 393, height: 600 } } });
  await fireEvent(await screen.findByLabelText('Bottom edge'), 'accessibilityAction', { nativeEvent: { actionName: 'increment' } });
  await press('Use this part');
  await press('Read 1 page');
  await screen.findByText('Which month is it?');
  expect(readPage).toHaveBeenCalledWith('file:///cache/part.jpg');
  expect(discardPhoto).toHaveBeenCalledWith('file:///cache/raw.jpg');
});

it('opens each new photo in the crop screen, one after the other', async () => {
  mockCropFirst = true;
  try {
    pageIs(malayalam);
    picked('one.jpg', 'two.jpg');
    await open();
    await press('Choose photos');
    await fireEvent(await screen.findByTestId('crop'), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 393, height: 600 } } });
    await fireEvent(await screen.findByLabelText('Bottom edge'), 'accessibilityAction', { nativeEvent: { actionName: 'increment' } });
    await press('Use this part');
    await waitFor(() => expect(discardPhoto).toHaveBeenCalledWith('file:///cache/one.jpg'));
    await press('Use the whole photo');
    await waitFor(() => expect(screen.queryByTestId('crop')).toBeNull());
    await press('Read 2 pages');
    await waitFor(() => expect(readPage).toHaveBeenCalledTimes(2));
    expect(jest.mocked(readPage).mock.calls.map(([uri]) => uri)).toEqual(['file:///cache/part.jpg', 'file:///cache/two.jpg']);
  } finally {
    mockCropFirst = false;
  }
});

describe('a photo of three months', () => {
  /** October to December 2026, one under the other, as printed for Palakkad. */
  const calendar = severalMonths();
  const ask = async (over = {}) => {
    id = (await appStore().createMasjid(details({ timezone: 'Asia/Kolkata', latitude: 10.7867, longitude: 76.6548, ...over }))).id;
    pageIs(calendar);
    await open();
    await press('Choose photos');
    await press('Read 1 page');
    await screen.findByText('Which months are these?');
  };
  const used = () => screen.getAllByRole('switch').map((s) => s.props.accessibilityState.checked);

  it('suggests them from the sun, leaves out those that are over, and saves the rest', async () => {
    await ask();
    for (const name of ['October 2026', 'November 2026', 'December 2026']) expect(screen.getByText(name)).toBeOnTheScreen();
    expect(screen.getByText('The months were worked out from the times of sunrise and sunset. Please check them.')).toBeOnTheScreen();
    expect(used()).toEqual([false, false, true]);
    await press('Next');
    expect(await screen.findByText('December 2026')).toBeOnTheScreen();
    await press('The columns are right');
    await press('Save 31 days');
    await eventually(async () => expect(await saved()).toHaveLength(31));
    expect((await saved()).every((d) => d.startsWith('2026-12'))).toBe(true);
  });

  it('asks where nothing says which, fills in the months that follow, and reads each as its own', async () => {
    await ask({ latitude: null, longitude: null, locationSource: null });
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
    await press('Choose the month, Days 13 to 31');
    await fireEvent.press(screen.getByRole('radio', { name: 'October 2026' }));
    expect(used()).toEqual([true, false, true]);
    await fireEvent.press(screen.getAllByRole('switch')[1]!);
    await press('Next');
    await press('The columns are right');
    expect(await screen.findByText('October 2026, November 2026, December 2026')).toBeOnTheScreen();
    expect((await appStore().getDraft(id))!.payload).toMatchObject({ month: '2026-10', months: { '0.0': '2026-10' } });
    await press(/^Save \d+ days/);
    await eventually(async () => expect((await saved()).length).toBeGreaterThan(70));
    for (const { date, adhan: a } of await appStore().history(id)) {
      expect([date, a.dhuhr, a.asr, a.maghrib, a.isha, a.fajr, a.sunrise]).toEqual([date, ...[0, 1, 2, 3, 4, 5].map((c) => calendar.at(date, c))]);
    }
  });
});

describe('Iqamas that are not on the page', () => {
  it('are confirmed for every day at once, from one saved day, and can be taken out or changed', async () => {
    const own = malayalam.truth.rows['2026-12-05']!;
    await appStore().saveDays(id, [day('2026-11-30', {
      adhan: { fajr: own[0]!, sunrise: own[1]!, dhuhr: own[2]!, asr: own[3]!, maghrib: own[4]!, isha: own[5]! },
      iqama: { fajr: own[0]! + 25, asr: own[3]! + 15 }, khutbah: 765,
    })]);
    await toReview();
    expect(screen.getByText('Iqama is missing on 31 days')).toBeOnTheScreen();
    expect(screen.getByText('Fajr: 25 min after the Adhan')).toBeOnTheScreen();
    expect(screen.queryByText(/^Dhuhr:/)).not.toBeOnTheScreen();
    await press('Confirm Iqama for all 31 days');
    expect(await screen.findByText('Iqama confirmed for 31 days')).toBeOnTheScreen();
    await press('Take them out');
    await press('Confirm Iqama for all 31 days');
    await fireEvent.press((await screen.findAllByRole('button', { name: /^Asr Iqama, / }))[0]!);
    await typeDigits('400');
    await fireEvent.press(screen.getByRole('button', { name: 'Done' }));
    await press('Save 31 days');
    await eventually(async () => expect(await saved()).toHaveLength(32));
    const first = (await appStore().getDay(id, '2026-12-01'))!, last = (await appStore().getDay(id, '2026-12-25'))!;
    expect(first).toMatchObject({ iqama: { asr: 960 }, fromEstimate: ['fajrIqama'] });
    expect(last.iqama).toEqual({ fajr: last.adhan.fajr + 25, asr: last.adhan.asr + 15 });
    expect(last).toMatchObject({ khutbah: 765, fromEstimate: ['fajrIqama', 'asrIqama', 'khutbah'] });
  });

  it('are asked for first where no saved day has any', async () => {
    await toReview();
    expect(screen.getByText(/^No Iqama times were found here/)).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: /^Confirm Iqama/ })).not.toBeOnTheScreen();
  });
});

it('does not let two columns have one meaning', async () => {
  await toColumns();
  await press(/^Change, Column 1,/);
  await fireEvent.press(screen.getByRole('radio', { name: 'Sunrise' }));
  expect(screen.getByText('Two columns have the same meaning. Change one of them, or leave it out.')).toBeOnTheScreen();
  expect(screen.getByRole('button', { name: 'The columns are right' })).toBeDisabled();
});

it('shows an unclear time empty beside its photo, takes the typed one, and saves the finished days first', async () => {
  await toDulwich();
  await drawAll();
  const cell = await screen.findByRole('button', { name: /^Dhuhr Adhan, Not set/ });
  expect(screen.getByLabelText('Dhuhr Adhan in your photo')).toBeOnTheScreen();
  const ready = Number(/\d+/.exec(screen.getByRole('button', { name: /^Save \d+ days/ }).props.accessibilityLabel ?? screen.getByText(/^Save \d+ days/).props.children)![0]);
  expect(ready).toBeLessThan(31);

  await fireEvent.press(cell);
  await typeDigits('1219');
  await fireEvent.press(screen.getByRole('button', { name: 'Done' }));
  await waitFor(() => expect(screen.queryByRole('button', { name: /^Dhuhr Adhan, Not set/ })).not.toBeOnTheScreen());
  await press(`Save ${ready + 1} days`);
  await eventually(async () => expect(await saved()).toHaveLength(ready + 1));
  expect((await appStore().getDay(id, '2026-01-21'))!.adhan.dhuhr).toBe(12 * 60 + 19);

  // The unfinished days are still there, and still a draft.
  expect(await screen.findByText(`${ready + 1} days saved`)).toBeOnTheScreen();
  const draft = (await appStore().getDraft(id))!.payload as { saved: string[] };
  expect(draft.saved).toHaveLength(ready + 1);
});

it('keeps a correction when a column is changed from the review', async () => {
  await toReview();
  await fireEvent.press(screen.getAllByRole('button', { name: /^Fajr Adhan, / })[0]!);
  await typeDigits('601');
  await fireEvent.press(screen.getByRole('button', { name: 'Done' }));
  // 1 and 2 December are one line on the page.
  expect(await screen.findAllByRole('button', { name: /^Fajr Adhan, 6:01 AM/ })).toHaveLength(2);
  await press('Change columns');
  await press(/^Change, Column 6,/);
  await fireEvent.press(screen.getByRole('radio', { name: /^Leave out/ }));
  await press('The columns are right');
  expect(await screen.findAllByRole('button', { name: /^Fajr Adhan, 6:01 AM/ })).toHaveLength(2);
  // Without an Isha no day can be saved.
  expect(screen.getByText('The page shows no Isha Adhan on 31 days.')).toBeOnTheScreen();
  expect(screen.getByRole('button', { name: 'Save 0 days' })).toBeDisabled();
});

it('asks before replacing saved dates, keeps them unless told otherwise, and never touches a one-day change', async () => {
  await appStore().saveDays(id, [day('2026-12-02'), day('2026-12-03')]);
  await appStore().setOverrides(id, '2026-12-03', { asrIqama: 850 });
  await toReview();
  await press('Save 31 days');
  expect(await screen.findByText('2 dates already have saved times.')).toBeOnTheScreen();
  expect(screen.getByRole('radio', { name: /^Keep what is saved/ })).toBeChecked();
  expect(await saved()).toHaveLength(2);
  await press('Save 29 days');
  await eventually(async () => expect(await saved()).toHaveLength(31));
  expect((await appStore().getDay(id, '2026-12-02'))!.source).toBe('manual');
  await finished();
});

it('replaces saved dates when told to, under their one-day changes', async () => {
  await appStore().saveDays(id, [day('2026-12-02')]);
  await appStore().setOverrides(id, '2026-12-02', { asrIqama: 850 });
  await toReview();
  await press('Save 31 days');
  await fireEvent.press(await screen.findByRole('radio', { name: /^Replace with this timetable/ }));
  await fireEvent.press(screen.getAllByRole('button', { name: 'Save 31 days' }).at(-1)!);
  await eventually(async () => expect((await appStore().getDay(id, '2026-12-02'))!.source).toBe('monthly_scan'));
  expect((await appStore().facts(id)).overrides).toEqual([{ date: '2026-12-02', field: 'asrIqama', at: 850 }]);
  await finished();
});

it('comes back to an unfinished timetable with its corrections, and can discard it', async () => {
  await toReview();
  await fireEvent.press(screen.getAllByRole('button', { name: /^Fajr Adhan, / })[0]!);
  await typeDigits('601');
  await fireEvent.press(screen.getByRole('button', { name: 'Done' }));
  await eventually(async () => expect(((await appStore().getDraft(id))!.payload as { typed: unknown[] }).typed).toHaveLength(2));
  await screen.unmount();

  await renderApp('/dates');
  expect(await screen.findByText('Your December 2026 timetable is not finished')).toBeOnTheScreen();
  await press('Continue');
  // The corrected days are further down the list. The next one comes first, because it is now far from them.
  expect(await screen.findByRole('button', { name: /^Fajr Adhan, 5:17 AM, Fajr Adhan has moved more than 15 minutes/ })).toBeOnTheScreen();
  expect(readPage).toHaveBeenCalledTimes(1);
  await screen.unmount();

  const { press: answer } = dialogs();
  await open();
  await press('Discard');
  await answer('Discard');
  await eventually(async () => expect(await appStore().getDraft(id)).toBeNull());
  await waitFor(() => expect(screen.queryByText('You have a timetable to finish')).not.toBeOnTheScreen());
  expect(await saved()).toEqual([]);
});

it('does not open a damaged draft, but lets it be discarded', async () => {
  const importId = await appStore().createImport(id, 'monthly', '2026-12', ['p.jpg']);
  await appStore().saveDraft(importId, { v: 1, pages: 'gone' });
  const { press: answer } = dialogs();
  await open('?resume=1');
  expect(await screen.findByText('An unfinished timetable cannot be opened')).toBeOnTheScreen();
  expect(screen.queryByRole('button', { name: /^Continue/ })).not.toBeOnTheScreen();
  await press('Discard');
  await answer('Discard');
  await eventually(async () => expect(await appStore().getDraft(id)).toBeNull());
});

it('says so when the camera is not allowed, and still offers the photos', async () => {
  jest.mocked(ImagePicker.requestCameraPermissionsAsync).mockResolvedValueOnce({ granted: false } as never);
  await open();
  await press('Take a photo');
  expect(await screen.findByText('The camera is turned off for this app')).toBeOnTheScreen();
  expect(screen.getByRole('button', { name: 'Open settings' })).toBeOnTheScreen();
  expect(screen.getByRole('button', { name: 'Choose photos' })).toBeEnabled();
});

it('names the pages that could not be used, and keeps the good ones', async () => {
  pageIs(malayalam);
  picked('good.jpg', 'bad.jpg', 'cat.jpg');
  jest.mocked(readPage)
    .mockResolvedValueOnce({ text: malayalam.text, digits: 'latin', photo: { uri: 'file:///cache/page.jpg', width: 1, height: 1 } })
    .mockRejectedValueOnce(new Error('unreadable'))
    .mockResolvedValueOnce({ text: { width: 100, height: 100, tokens: [] }, digits: 'latin', photo: { uri: 'file:///cache/plain-cat.jpg', width: 1, height: 1 } });
  await open();
  await press('Choose photos');
  await press('Read 3 pages');
  const failed = await screen.findByText('This photo could not be read');
  expect(within(failed.parent!).getByText('Page 2')).toBeOnTheScreen();
  expect(screen.getByText('No timetable was found in this photo')).toBeOnTheScreen();
  expect(discardPhoto).toHaveBeenCalledWith('file:///cache/plain-cat.jpg');
  expect(await appStore().getDraft(id)).toBeNull();
  await press('Next');
  expect(await screen.findByText('Which month is it?')).toBeOnTheScreen();
});

it('says that Arabic numbers cannot be read on Android', async () => {
  jest.mocked(readsArabicDigits).mockReturnValue(false);
  pageIs(fixture('f8_urdu_persian.phone'));
  await open();
  await press('Choose photos');
  await press('Read 1 page');
  expect(await screen.findByText('Arabic numbers cannot be read on this phone')).toBeOnTheScreen();
  await press('Enter the times yourself');
  expect(await screen.findByRole('button', { name: 'Save times' })).toBeOnTheScreen();
});

it('stops reading when cancelled', async () => {
  pageIs(malayalam);
  let finish: (page: never) => void = () => undefined;
  jest.mocked(readPage).mockReturnValue(new Promise((done) => (finish = done as never)));
  const user = await open();
  await press('Choose photos');
  await user.press(await screen.findByRole('button', { name: 'Read 1 page' })); // does not wait for the reading
  await press('Cancel');
  await act(async () => finish({ text: malayalam.text, digits: 'latin', photo: { uri: 'file:///cache/late.jpg', width: 1, height: 1 } } as never));
  expect(discardPhoto).toHaveBeenCalledWith('file:///cache/late.jpg');
  expect(screen.getByRole('button', { name: 'Read 1 page' })).toBeOnTheScreen();
  expect(await appStore().getDraft(id)).toBeNull();
});

it('uses one Iqama time every day only when asked to', async () => {
  await toDulwich();
  expect((await appStore().facts(id)).iqamaRules).toEqual({});
  await press('Use 1:00 PM, Dhuhr Iqama');
  await eventually(async () => expect((await appStore().facts(id)).iqamaRules.dhuhr).toMatchObject({ kind: 'fixed', at: 780 }));
  expect(screen.queryByRole('button', { name: 'Use 1:00 PM, Dhuhr Iqama' })).not.toBeOnTheScreen();
  expect(await saved()).toEqual([]);
});

it('leaves a day out, and brings it back', async () => {
  await toReview();
  await press(/^Leave this day out, .*1 December/);
  await press(/^Include again, .*1 December/);
  expect(await screen.findByRole('button', { name: 'Save 31 days' })).toBeOnTheScreen();
});

it('fills a prayer the page does not have only when asked, and marks it as an estimate', async () => {
  id = (await appStore().createMasjid(details({ name: 'Kerala', timezone: 'Asia/Kolkata', latitude: 10.5, longitude: 76.2 }))).id;
  await toColumns();
  await press(/^Change, Column 6,/);
  await fireEvent.press(screen.getByRole('radio', { name: /^Leave out/ }));
  await press('The columns are right');
  expect(await screen.findByRole('button', { name: 'Save 0 days' })).toBeDisabled();
  await press(/^Fill Isha with an estimate/);
  await press('Save 31 days');
  await eventually(async () => expect(await saved()).toHaveLength(31));
  expect((await appStore().getDay(id, '2026-12-02'))!.estimatedAdhans).toEqual(['isha']);
  await finished();
});

it('moves everything to another month, and asks about the columns again', async () => {
  await toReview();
  await press('Change month');
  await fireEvent.press(await screen.findByRole('radio', { name: 'January 2027' }));
  await press('Next');
  await press('The columns are right');
  expect(await screen.findByText('Friday 1 January 2027')).toBeOnTheScreen();
  expect(await appStore().getDraft(id)).toMatchObject({ month: '2027-01', photos: ['kept-page.jpg'] });
  await press('Save 31 days');
  await eventually(async () => expect(await saved()).toContain('2027-01-31'));
  await finished();
});

it('is Arabic throughout, with the photo never mirrored, at the largest text on a small phone', async () => {
  await appStore().updateSettings({ language: 'ar' });
  phoneScreen({ fontScale: 3.1, width: 320, height: 568 });
  pageIs(malayalam);
  await open();
  await press('اختيار صور');
  await press('قراءة صفحة واحدة');
  await fireEvent.press((await screen.findAllByRole('radio', { name: /2026/ })).at(-1)!);
  await press('التالي');
  await press('الأعمدة صحيحة');
  expect(await screen.findByText('31 يومًا جاهزًا للحفظ')).toBeOnTheScreen();
  await fireEvent.press(screen.getAllByRole('button', { name: /^أذان الفجر/ })[0]!);
  const strip = await screen.findByLabelText('أذان الفجر في صورتك');
  expect(StyleSheet.flatten(strip.props.style).direction).toBe('ltr');
  const shown = screen.container.queryAll((n) => n.type === 'Text').flatMap((n) => n.children).filter((c) => typeof c === 'string');
  expect(shown.filter((w) => /[A-Za-z]{2,}/.test(w.replace(/Masjid Noor|English/, '')))).toEqual([]);
});

describe('a page that is a known method', () => {
  const kerala = { timezone: 'Asia/Kolkata', country: 'India', city: 'Kozhikode', latitude: 11.1, longitude: 75.9 };
  const review = async (month = 'December 2026') => {
    await read(malayalam);
    await fireEvent.press(screen.getByRole('radio', { name: month }));
    await press('Next');
    await press('The columns are right');
    await screen.findByText('31 days ready to save');
  };

  it('is compared, asked about, and then not saved', async () => {
    id = (await appStore().createMasjid(details(kerala))).id;
    await review();
    expect(screen.getByText('These times match a known method: University of Islamic Sciences, Karachi')).toBeOnTheScreen();
    await press('See how they compare');
    expect(await screen.findByText('31 days compared')).toBeOnTheScreen();
    expect(screen.getByText('Maghrib: your masjid is 1 minute later')).toBeOnTheScreen();
    expect(screen.getByText('Not the same to the minute')).toBeOnTheScreen();
    expect((await appStore().facts(id)).follows).toBeNull(); // only looked at
    await press('Yes, follow this method');
    await eventually(async () => expect((await appStore().facts(id)).follows).toMatchObject({ method: 'karachi', minutes: { maghrib: 1 } }));
    await finished();
    expect(await saved()).toEqual([]);
    expect(await appStore().getDraft(id)).toBeNull();
  });

  it('can be kept as a timetable instead', async () => {
    id = (await appStore().createMasjid(details(kerala))).id;
    await review();
    await press('See how they compare');
    await press('No, keep the timetable');
    await press('Save 31 days');
    await eventually(async () => expect(await saved()).toHaveLength(31));
    expect((await appStore().facts(id)).follows).toBeNull();
  });

  it('is not asked about where the times do not match, and says so when the masjid follows another method', async () => {
    await appStore().follow(id, { method: 'egyptian', asr: 'standard', minutes: { fajr: 0, sunrise: 0, dhuhr: 0, asr: 0, maghrib: 0, isha: 0 } }, { rules: {}, days: {} });
    await review(); // the same page for a masjid in London
    expect(screen.queryByText(/^These times match/)).not.toBeOnTheScreen();
    expect(screen.getByText(/^Your masjid follows Egyptian General Authority of Survey here, but/)).toBeOnTheScreen();
  });
});
