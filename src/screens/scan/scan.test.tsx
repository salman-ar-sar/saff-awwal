import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import * as ImagePicker from 'expo-image-picker';

import { cropped } from '@/data/crop';
import { discardPhoto, readPhoto } from '@/data/photos';

import { appStore, day, details, dialogs, freshStore, NOW, renderApp, TODAY, typeDigits } from '../testing';

jest.mock('@/data/app', () => ({ openAppStore: async () => jest.requireActual('../testing').appStore() }));
jest.mock('expo-localization', () => jest.requireActual('../testing').localizationMock());
jest.mock('@/data/photos', () => ({
  readPhoto: jest.fn(), discardPhoto: jest.fn(), photoUri: (name: string) => `file:///kept/${name}`,
  keepingPhoto: jest.fn((_uri: string, save: (name: string) => Promise<unknown>) => save('kept.jpg')),
}));
jest.mock('@/data/crop', () => ({
  uprightCopy: jest.fn(async () => ({ uri: 'file:///cache/upright.jpg', width: 1500, height: 2000 })), cropped: jest.fn(async () => 'file:///cache/part.jpg'),
}));
let mockCropFirst = false;
jest.mock('@/data/crop-first', () => ({ cropFirst: () => mockCropFirst, setCropFirst: jest.fn() }));
jest.mock('expo-image-picker', () => ({
  requestCameraPermissionsAsync: jest.fn(async () => ({ granted: true })), launchCameraAsync: jest.fn(), launchImageLibraryAsync: jest.fn(),
  getPendingResultAsync: jest.fn(async () => null),
}));

const hm = (h: number, m: number) => h * 60 + m;
const cell = (value: string | null, over: object = {}) => ({ value, status: value ? 'time' : 'blank', conf: 0.95, box: [0.5, 0.3, 0.1, 0.05], ...over });
const FIELDS = {
  'fajr.adhan': cell('6:15'), 'fajr.iqama': cell('6:45'), sunrise: cell('8:05'), 'dhuhr.adhan': cell('12:05'), 'dhuhr.iqama': cell('12:45'),
  'asr.adhan': cell('1:45'), 'asr.iqama': cell('2:15'), 'maghrib.adhan': cell('3:56'), 'maghrib.iqama': cell('4:01'),
  'isha.adhan': cell('5:40'), 'isha.iqama': cell('7:00'), jumuah: cell('12:30'),
};
function photoOf(fields: object = {}, date: object = { value: TODAY, conf: 0.9 }) {
  jest.mocked(ImagePicker.launchCameraAsync).mockResolvedValue({ canceled: false, assets: [{ uri: 'file:///cache/raw.jpg' }] } as never);
  jest.mocked(readPhoto).mockResolvedValue({
    json: JSON.stringify({ found: true, fields: { ...FIELDS, ...fields }, date }), photo: { uri: 'file:///cache/board.jpg', width: 1500, height: 2000 },
  });
}

let id: string;
beforeEach(async () => {
  mockCropFirst = false;
  jest.spyOn(Date, 'now').mockReturnValue(NOW);
  jest.clearAllMocks();
  await freshStore();
  id = (await appStore().createMasjid(details())).id;
});
afterEach(async () => {
  jest.restoreAllMocks();
  await appStore().close();
});

async function scan(url = `/masjid/${id}/scan`) {
  const user = await renderApp(url);
  await user.press(await screen.findByRole('button', { name: 'Take a photo' }));
  const read = await waitFor(() => screen.queryByRole('button', { name: 'Read the times' }));
  if (read) await user.press(read);
  return user;
}

it('fills the editor from a photo and saves only when told to', async () => {
  photoOf();
  const user = await scan();
  expect(await screen.findByText('12 times read')).toBeOnTheScreen();
  expect(screen.getByText('Read clearly')).toBeOnTheScreen();
  expect(screen.getByRole('button', { name: /^Dhuhr Iqama, 12:45 PM/ })).toBeOnTheScreen();
  expect(discardPhoto).toHaveBeenCalledWith('file:///cache/raw.jpg');
  expect(await appStore().getDay(id, TODAY)).toBeNull();

  await user.press(screen.getByRole('button', { name: /^Save for/ }));
  await waitFor(async () => expect(await appStore().getDay(id, TODAY)).not.toBeNull());
  expect(await appStore().getDay(id, TODAY)).toMatchObject({
    source: 'daily_scan', photo: 'kept.jpg', khutbah: hm(12, 30), adhan: { fajr: hm(6, 15), isha: hm(17, 40) }, iqama: { isha: hm(19, 0) },
  });
});

it('leaves an unclear time empty, says so, and shows its place in the photo while it is typed', async () => {
  photoOf({ 'asr.adhan': cell('1:46', { conf: 0.4 }) });
  const user = await scan();
  expect(await screen.findByText('1 not clear')).toBeOnTheScreen();
  expect(screen.getByText('Left empty because they were not clear: Asr Adhan.')).toBeOnTheScreen();
  await user.press(screen.getByRole('button', { name: /^Save for/ }));
  expect(await screen.findByText('Fix 1 thing before saving')).toBeOnTheScreen();
  expect(await appStore().history(id)).toEqual([]);

  await fireEvent.press(screen.getByRole('button', { name: /^Asr Adhan, Not set/ }));
  expect(screen.getByLabelText('This part of the board in your photo')).toBeOnTheScreen();
  await typeDigits('145');
  await fireEvent.press(screen.getByRole('button', { name: 'Done' }));
  await user.press(screen.getByRole('button', { name: /^Save for/ }));
  await waitFor(async () => expect((await appStore().getDay(id, TODAY))?.adhan.asr).toBe(hm(13, 45)));
});

it('offers a marked estimate for a blank Fajr, never one of its own accord', async () => {
  await appStore().saveDays(id, [day('2026-12-24')]);
  photoOf({ 'fajr.adhan': cell(null) });
  const user = await scan();
  expect(await screen.findByText('The board shows no time for: Fajr Adhan.')).toBeOnTheScreen();
  expect(screen.getByRole('button', { name: /^Fajr Adhan, Not set/ })).toBeOnTheScreen();
  await user.press(screen.getByRole('button', { name: 'Fill Fajr with an estimate' }));
  expect(screen.getByRole('button', { name: /^Fajr Adhan, 6:1[4-7] AM, Estimate/ })).toBeOnTheScreen();
  await user.press(screen.getByRole('button', { name: /^Save for/ }));
  await waitFor(async () => expect(await appStore().getDay(id, TODAY)).toMatchObject({ source: 'daily_scan', estimatedAdhans: ['fajr'] }));
});

it('saves to the date on the board, and keeps corrections when the user changes it', async () => {
  photoOf({}, { value: '2026-12-22', conf: 0.9 });
  const user = await scan();
  expect(await screen.findByText(/^The board shows .*22 December 2026, so/)).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole('button', { name: /^Isha Iqama/ }));
  await typeDigits('705');
  await fireEvent.press(screen.getByRole('button', { name: 'Done' }));
  await user.press(screen.getByRole('button', { name: 'Use today instead' }));
  expect(await screen.findByText(/^The board shows .*22 December 2026, which is a different date/)).toBeOnTheScreen();
  await user.press(screen.getByRole('button', { name: /^Save for/ }));
  await waitFor(async () => expect((await appStore().getDay(id, TODAY))?.iqama.isha).toBe(hm(19, 5)));
  expect(await appStore().getDay(id, '2026-12-22')).toBeNull();
});

it('asks about the date when it could not be read, and warns before replacing saved times', async () => {
  await appStore().saveDays(id, [day(TODAY)]);
  photoOf({}, { value: '2026-12-22', conf: 0.3 });
  await scan();
  expect(await screen.findByText(/^The date on the board could not be read/)).toBeOnTheScreen();
  expect(screen.getByText('These times are already saved. Saving replaces this date only.')).toBeOnTheScreen();
  expect((await appStore().getDay(id, TODAY))!.source).toBe('manual');
});

it('explains a refused camera, a bad photo and a photo with no board, and saves nothing', async () => {
  jest.mocked(ImagePicker.requestCameraPermissionsAsync).mockResolvedValueOnce({ granted: false } as never);
  const user = await scan();
  expect(await screen.findByText('The camera is turned off for this app')).toBeOnTheScreen();
  photoOf();
  jest.mocked(readPhoto).mockRejectedValueOnce(new Error('unreadable'));
  await user.press(screen.getByRole('button', { name: 'Take a photo' }));
  await user.press(await screen.findByRole('button', { name: 'Read the times' }));
  expect(await screen.findByText('That photo could not be opened')).toBeOnTheScreen();
  jest.mocked(readPhoto).mockResolvedValueOnce({ json: '{"found":false}', photo: { uri: 'file:///cache/b.jpg', width: 10, height: 10 } });
  await user.press(screen.getByRole('button', { name: 'Take a photo' }));
  await user.press(await screen.findByRole('button', { name: 'Read the times' }));
  expect(screen.getByRole('button', { name: 'Crop and try again' })).toBeOnTheScreen();
  expect(await screen.findByText('The board could not be read')).toBeOnTheScreen();
  await user.press(screen.getByRole('button', { name: 'Enter the times yourself' }));
  expect(await screen.findByRole('button', { name: /^Fajr Adhan, Not set/ })).toBeOnTheScreen();
  expect(await appStore().history(id)).toEqual([]);
});

it('reads only the part the photo was cropped to', async () => {
  photoOf();
  const user = await renderApp(`/masjid/${id}/scan`);
  await user.press(await screen.findByRole('button', { name: 'Take a photo' }));
  await user.press(await screen.findByRole('button', { name: 'Crop' }));
  await fireEvent(await screen.findByTestId('crop'), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 393, height: 600 } } });
  const top = await screen.findByLabelText('Top edge');
  await fireEvent(top, 'accessibilityAction', { nativeEvent: { actionName: 'increment' } });
  await fireEvent(top, 'accessibilityAction', { nativeEvent: { actionName: 'increment' } });
  expect(screen.getByLabelText('Top edge').props.accessibilityValue).toEqual({ text: '10% cut off' });
  await user.press(screen.getByRole('button', { name: 'Use this part' }));
  expect(jest.mocked(cropped).mock.calls[0]![1]).toMatchObject({ x: 0, y: 0.1, w: 1 });
  await user.press(await screen.findByRole('button', { name: 'Read the times' }));
  expect(await screen.findByText('12 times read')).toBeOnTheScreen();
  expect(readPhoto).toHaveBeenCalledWith('file:///cache/part.jpg');
  expect(discardPhoto).toHaveBeenCalledWith('file:///cache/raw.jpg');
});

it('opens a new photo in the crop screen by itself, and takes it whole if nothing is cut', async () => {
  mockCropFirst = true;
  photoOf();
  const user = await renderApp(`/masjid/${id}/scan`);
  await user.press(await screen.findByRole('button', { name: 'Take a photo' }));
  await user.press(await screen.findByRole('button', { name: 'Use the whole photo' }));
  expect(screen.queryByTestId('crop')).toBeNull();
  await user.press(await screen.findByRole('button', { name: 'Read the times' }));
  expect(await screen.findByText('12 times read')).toBeOnTheScreen();
  expect(cropped).not.toHaveBeenCalled();
  expect(readPhoto).toHaveBeenCalledWith('file:///cache/raw.jpg');
});

it('shows the photo again with the saved times, and keeps it through a correction', async () => {
  await appStore().saveDays(id, [day(TODAY, { source: 'daily_scan', photo: 'kept.jpg' })]);
  const { alert } = dialogs();
  const user = await renderApp(`/masjid/${id}/timetable?date=${TODAY}`);
  await user.press(await screen.findByLabelText('Photo of the board'));
  await user.press(await screen.findByRole('button', { name: 'Zoom in' }));
  await user.press(screen.getByRole('button', { name: 'Close' }));
  await fireEvent.press(screen.getByRole('button', { name: /^Dhuhr Iqama/ }));
  await typeDigits('1250');
  await fireEvent.press(screen.getByRole('button', { name: 'Done' }));
  await user.press(screen.getByRole('button', { name: 'Save changes' }));
  await waitFor(async () => expect((await appStore().getDay(id, TODAY))!.iqama.dhuhr).toBe(hm(12, 50)));
  expect(await appStore().getDay(id, TODAY)).toMatchObject({ source: 'daily_scan', photo: 'kept.jpg' });
  expect(alert).not.toHaveBeenCalled();
});
