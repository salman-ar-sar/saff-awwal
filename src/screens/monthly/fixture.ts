/// <reference types="node" />
// Tests only: what a reader made of a real page, in place of the phone's own.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';

import type { CellRead, PageText } from '@/core/monthly';
import type { Box, ServiceDate } from '@/core/types';

import type { Columns } from './draft';

interface Fixture {
  month: string; columns: Columns; width: number; height: number;
  tokens: [string, number, ...number[]][]; boxes: number[][]; cells: ([string, number] | null)[]; grey: string;
}
interface Truth { month: string; fields: string[]; rows: Record<ServiceDate, (number | null)[]> }

const json = <T>(name: string) => JSON.parse(readFileSync(join(__dirname, '../../core/monthly/fixtures', `${name}.json`), 'utf8')) as T;

export function fixture(name: string, truthName = name.split('.')[0]!) {
  const f = json<Fixture>(name), truth = json<Truth>(`${truthName}.truth`);
  const text: PageText = {
    width: f.width, height: f.height,
    tokens: f.tokens.map(([word, confidence, ...q]) => ({ text: word, confidence, quad: [0, 2, 4, 6].map((i) => ({ x: q[i]! / 1e4, y: q[i + 1]! / 1e4 })) })),
  };
  const grey = inflateSync(Buffer.from(f.grey, 'base64'));
  let n = 0;
  const cells = f.cells.map((c): CellRead | null => (c ? { text: c[0], confidence: c[1], grey: [...grey.subarray(n * 768, ++n * 768)] } : null));
  /** The second look at each box, where the fixture has one. */
  const readCells = (boxes: Box[]) => boxes.map((b) => {
    const at = f.boxes.findIndex(([x, y, w, h]) => [b.x - x! / 1e4, b.y - y! / 1e4, b.w - w! / 1e4, b.h - h! / 1e4].every((d) => Math.abs(d) < 2e-4));
    return at < 0 ? null : cells[at]!;
  });
  return { text, columns: f.columns, month: truth.month, truth, readCells };
}

/** A printed calendar: October to December 2026 under one another. Read whole, with no second look. */
export function severalMonths() {
  const { width, height, tokens, truth } = json<{ width: number; height: number; tokens: Fixture['tokens']; truth: string[] }>('several/chandrika');
  const text: PageText = { width, height, tokens: tokens.map(([word, confidence, ...q]) => ({ text: word, confidence, quad: [0, 2, 4, 6].map((i) => ({ x: q[i]! / 1e4, y: q[i + 1]! / 1e4 })) })) };
  /** What is printed, in the order of the page: Dhuhr, Asr, Maghrib, Isha, Fajr, sunrise. */
  const at = (date: ServiceDate, column: number) => {
    const day = Number(date.slice(8));
    const row = truth.map((line) => line.split(' ')).find(([month, days]) => {
      const [from, to] = days!.split('-').map(Number);
      return month === date.slice(5, 7) && day >= from! && day <= to!;
    })!;
    const [h, m] = row[2 + column]!.split('.').map(Number);
    return h! * 60 + m! + (column > 0 && column < 4 ? 720 : 0);
  };
  return { text, at, readCells: (boxes: Box[]): (CellRead | null)[] => boxes.map(() => null) };
}
