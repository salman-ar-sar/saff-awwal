import { screen } from '@testing-library/react-native';
import { getDocumentAsync } from 'expo-document-picker';
import { shareAsync } from 'expo-sharing';
import { Platform } from 'react-native';

import { appStore, day, details, dialogs, freshStore, NOW, renderApp, TODAY } from '../testing';

const mockFiles = new Map<string, string>();
jest.mock('@/data/app', () => ({ openAppStore: async () => jest.requireActual('../testing').appStore() }));
jest.mock('expo-localization', () => jest.requireActual('../testing').localizationMock());
const mockSave = jest.fn(async (_name: string, _mime: string, _text: string) => undefined);
jest.mock('./downloads', () => ({ downloads: { save: (...a: [string, string, string]) => mockSave(...a) } }));
jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn() }));
jest.mock('expo-sharing', () => ({ shareAsync: jest.fn(async () => undefined) }));
jest.mock('expo-file-system', () => {
  class File {
    uri: string;
    constructor(...parts: string[]) { this.uri = parts.join('/'); }
    get name() { return this.uri.split('/').pop()!; }
    get exists() { return mockFiles.has(this.uri); }
    get size() { return mockFiles.get(this.uri)?.length ?? 0; }
    create() { mockFiles.set(this.uri, ''); }
    writeSync(text: string) { mockFiles.set(this.uri, text); }
    delete() { mockFiles.delete(this.uri); }
    async text() {
      if (!this.exists) throw new Error('gone');
      return mockFiles.get(this.uri)!;
    }
  }
  const cache = { toString: () => 'cache', list: () => [...mockFiles.keys()].map((uri) => new File(uri)) };
  return { File, Directory: class {}, Paths: { cache, document: 'document' } };
});

let saved = '';
beforeEach(async () => {
  jest.spyOn(Date, 'now').mockReturnValue(NOW);
  mockFiles.clear();
  jest.mocked(shareAsync).mockClear();
  await freshStore();
  const { id } = await appStore().createMasjid(details());
  await appStore().saveDays(id, [day('2026-12-24'), day(TODAY)]);
  saved = await appStore().exportBackup();
});
afterEach(async () => {
  jest.restoreAllMocks();
  await appStore().close();
});

const offer = (text: string | null) => {
  if (text !== null) mockFiles.set('cache/picked', text);
  jest.mocked(getDocumentAsync).mockResolvedValue({ canceled: false, assets: [{ uri: 'cache/picked', name: 'x.json', lastModified: 0 }] });
};
const names = async () => (await appStore().listMasjids()).map((m) => m.name);

test('saves a dated file and hands it to the share sheet', async () => {
  mockFiles.set('cache/saff-awwal-backup-2026-01-01.json', 'old');
  const user = await renderApp('/settings');
  await user.press(await screen.findByRole('button', { name: 'Backup and restore' }));
  expect(await screen.findByText('Board photos and custom sounds are not included.')).toBeOnTheScreen();
  await user.press(screen.getByRole('button', { name: 'Save a backup' }));
  expect(jest.mocked(shareAsync).mock.calls[0]![0]).toBe('cache/saff-awwal-backup-2026-12-25.json');
  expect([...mockFiles]).toEqual([['cache/saff-awwal-backup-2026-12-25.json', saved]]);
});

test('says so when the backup cannot be saved', async () => {
  jest.mocked(shareAsync).mockRejectedValueOnce(new Error('no share sheet'));
  const dialog = dialogs();
  const user = await renderApp('/backup');
  await user.press(await screen.findByRole('button', { name: 'Save a backup' }));
  expect(dialog.title()).toBe('The backup was not saved');
});

test('shows what is in a backup, changes nothing until confirmed, then replaces everything', async () => {
  const [first] = await appStore().listMasjids();
  await appStore().updateMasjid(first!.id, { name: 'Changed since' });
  offer(saved);
  const dialog = dialogs();
  const user = await renderApp('/backup');
  await user.press(await screen.findByRole('button', { name: 'Choose a file' }));
  expect(await screen.findByText('1 masjid')).toBeOnTheScreen();
  expect(screen.getByText('2 saved days')).toBeOnTheScreen();
  expect(screen.getByText('Thursday, 24 December 2026 to Friday, 25 December 2026')).toBeOnTheScreen();
  expect(screen.getByText('Made on Friday, 25 December 2026')).toBeOnTheScreen();
  expect(screen.getByText('This replaces everything on this phone')).toBeOnTheScreen();
  expect(mockFiles.size).toBe(0); // the picker's copy

  // Asked, then thought better of.
  await user.press(screen.getByRole('button', { name: 'Replace and restore' }));
  expect(dialog.title()).toBe('Replace everything on this phone?');
  await dialog.press('Cancel');
  expect(await names()).toEqual(['Changed since']);

  await user.press(screen.getByRole('button', { name: 'Replace and restore' }));
  await dialog.press('Replace and restore');
  expect(await screen.findByText('Backup restored')).toBeOnTheScreen();
  expect(await names()).toEqual(['Masjid Noor']);
});

test('cancelling before the question leaves everything as it was', async () => {
  offer(saved);
  const user = await renderApp('/backup');
  await user.press(await screen.findByRole('button', { name: 'Choose a file' }));
  await user.press(await screen.findByRole('button', { name: 'Cancel' }));
  expect(screen.queryByText('This replaces everything on this phone')).not.toBeOnTheScreen();
  jest.mocked(getDocumentAsync).mockResolvedValue({ canceled: true, assets: null });
  await user.press(screen.getByRole('button', { name: 'Choose a file' }));
  expect(screen.queryByText('This file was not restored')).not.toBeOnTheScreen();
  expect(await names()).toEqual(['Masjid Noor']);
});

test.each([
  ['cut short', () => saved.slice(0, 200), 'The file is damaged, incomplete or not a backup.'],
  ['another app’s', () => '{"a":1}', 'This is not a Saff Awwal backup.'],
  ['newer', () => saved.replace('"version": 3', '"version": 4'), /^It was made by a newer version/],
  ['with a wrong time in it', () => saved.replace('"06:15"', '"26:15"'), /^Some of what is in the file/],
  ['too large', () => ' '.repeat(20 * 1024 * 1024 + 1), /^The file is too large/],
  ['unreadable', () => null, /^The file could not be opened/],
])('a file that is %s is refused in plain words, and nothing changes', async (_kind, text, message) => {
  offer(text());
  const user = await renderApp('/backup');
  await user.press(await screen.findByRole('button', { name: 'Choose a file' }));
  expect(await screen.findByText('This file was not restored')).toBeOnTheScreen();
  expect(screen.getByText(message)).toBeOnTheScreen();
  expect(screen.getByText('Nothing on this phone was changed.')).toBeOnTheScreen();
  expect(screen.queryByRole('button', { name: 'Replace and restore' })).not.toBeOnTheScreen();
  expect(await appStore().exportBackup()).toBe(saved);
});

test('Android: saves to Downloads, without the share sheet', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  const user = await renderApp('/backup');
  await user.press(await screen.findByRole('button', { name: 'Save a backup' }));
  expect(await screen.findByText('The backup is in your phone’s Downloads')).toBeOnTheScreen();
  const [name, , text] = mockSave.mock.calls[0]!;
  expect(name).toBe('saff-awwal-backup-2026-12-25.json');
  expect(JSON.parse(text)).toMatchObject({ masjids: [{}] });
  expect(shareAsync).not.toHaveBeenCalled();
});

test('a new phone restores from Welcome, with nothing to replace and no warning about it', async () => {
  const [only] = await appStore().listMasjids();
  await appStore().deleteMasjid(only!.id, null);
  offer(saved);
  const user = await renderApp('/');
  await user.press(await screen.findByRole('button', { name: 'Restore a backup' }));
  await user.press(await screen.findByRole('button', { name: 'Choose a file' }));
  expect(await screen.findByText('1 masjid')).toBeOnTheScreen();
  expect(screen.queryByRole('button', { name: 'Save a backup' })).not.toBeOnTheScreen();
  expect(screen.queryByText('This replaces everything on this phone')).not.toBeOnTheScreen();
  expect(await names()).toEqual([]);
  await user.press(screen.getByRole('button', { name: 'Restore a backup' }));
  expect(await screen.findByText('Backup restored')).toBeOnTheScreen();
  expect(await names()).toEqual(['Masjid Noor']);
});
