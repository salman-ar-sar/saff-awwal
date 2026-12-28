import { cropFirst, setCropFirst } from './crop-first';

let mockText: string | null = null;
let mockBroken = false;
jest.mock('expo-file-system', () => ({
  Paths: { document: 'document' },
  File: class {
    get exists() { if (mockBroken) throw new Error('disk'); return mockText !== null; }
    textSync() { return mockText; }
    writeSync(text: string) { if (mockBroken) throw new Error('disk'); mockText = text; }
  },
}));

test('new photos open in the crop screen until the user turns it off', () => {
  expect(cropFirst()).toBe(true);
  setCropFirst(false);
  expect(cropFirst()).toBe(false);
  setCropFirst(true);
  expect(cropFirst()).toBe(true);
});

test('a storage fault keeps the crop screen, and a choice that cannot be saved is not lost in silence', () => {
  setCropFirst(false);
  mockBroken = true;
  expect(cropFirst()).toBe(true);
  expect(() => setCropFirst(true)).toThrow();
});
