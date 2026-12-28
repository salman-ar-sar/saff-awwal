import { File, Paths } from 'expo-file-system';

// A choice about this phone's screens, not about prayer times, so it is kept outside the database and its backups.
const choice = () => new File(Paths.document, 'crop-first.txt');

/** Whether every new photo opens in the crop screen. Yes, unless the user turned it off. */
export function cropFirst(): boolean {
  try {
    const file = choice();
    return !(file.exists && file.textSync() === 'off');
  } catch {
    return true;
  }
}

/** Throws if the phone cannot save it. */
export const setCropFirst = (on: boolean): void => choice().writeSync(on ? 'on' : 'off');
