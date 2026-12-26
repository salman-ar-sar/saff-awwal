import { useLocalSearchParams } from 'expo-router';

import { DatesScreen } from '@/screens/dates-screen';

export default function History() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <DatesScreen masjidId={id} />;
}
