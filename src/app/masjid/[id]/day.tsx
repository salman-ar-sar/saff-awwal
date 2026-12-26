import { useLocalSearchParams } from 'expo-router';

import { readDate } from '@/screens/editor/read-date';
import { DayScreen } from '@/screens/home/day-screen';

export default function Day() {
  const { id, date } = useLocalSearchParams<{ id: string; date?: string }>();
  return <DayScreen masjidId={id} date={readDate(date)} />;
}
