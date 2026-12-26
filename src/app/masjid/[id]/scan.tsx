import { useLocalSearchParams } from 'expo-router';

import { readDate } from '@/screens/editor/read-date';
import { ScanScreen } from '@/screens/scan/scan-screen';

export default function Scan() {
  const { id, date, first } = useLocalSearchParams<{ id: string; date?: string; first?: string }>();
  return <ScanScreen masjidId={id} date={readDate(date)} first={!!first} />;
}
