import { router, useLocalSearchParams } from 'expo-router';

import { METHODS } from '@/core/calc';
import type { CalculatedStart } from '@/screens/editor/calculation';
import { EditorScreen } from '@/screens/editor/editor-screen';
import { readDate } from '@/screens/editor/read-date';
import { findScan } from '@/screens/scan/session';

const goBack = () => (router.canGoBack() ? router.back() : router.replace('/'));
const goHome = () => router.dismissTo('/');

/** Parameters arrive as text, so anything unrecognised is ignored rather than guessed at. */
function readStart(method?: string, asr?: string): CalculatedStart | null {
  const known = METHODS.find((m) => m.id === method);
  return known && (asr === 'standard' || asr === 'hanafi') ? { method: known.id, asr } : null;
}

export default function Timetable() {
  const { id, date, copy, first, method, asr, scan, estimate } = useLocalSearchParams<{ id: string; date?: string; copy?: string; first?: string; method?: string; asr?: string; scan?: string; estimate?: string }>();
  return <EditorScreen masjidId={id} date={readDate(date)} start={estimate ? 'estimate' : readStart(method, asr)} copyDate={readDate(copy)} scan={findScan(scan)} first={!!first} onSaved={first ? goHome : goBack} />;
}
