/// <reference types="node" />
// Shared fixtures for the data tests.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { SaveDay } from '@/core/types';

import type { MasjidDetails } from './contract';
import { createTestStore } from './testing';

export function tempDir(): { file: (name?: string) => string; remove: () => void } {
  const dir = mkdtempSync(join(tmpdir(), 'mt-data-'));
  return { file: (name = 'app.db') => join(dir, name), remove: () => rmSync(dir, { recursive: true, force: true }) };
}

/** Deterministic ids and a clock that moves one second per reading. */
export function deps() {
  let t = 1_000_000;
  let n = 0;
  return { now: () => (t += 1000), uuid: () => `id-${String(++n).padStart(4, '0')}` };
}

export const open = (path?: string) => createTestStore({ path, ...deps() });

export const details = (over: Partial<MasjidDetails> = {}): MasjidDetails => ({
  name: 'Masjid Noor', nameAr: null, city: null, country: null, timezone: 'Asia/Kolkata',
  latitude: 10.5, longitude: 76.2, locationSource: 'manual', notes: null, ...over,
});

export const day = (date: string, over: Partial<SaveDay> = {}): SaveDay => ({
  date, source: 'manual', ifExists: 'stop', estimatedAdhans: [], acceptedWarnings: [],
  adhan: { fajr: 300, sunrise: 370, dhuhr: 750, asr: 960, maghrib: 1130, isha: 1210 },
  iqama: {}, ...over,
});
