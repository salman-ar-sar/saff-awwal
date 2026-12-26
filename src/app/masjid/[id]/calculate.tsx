import { useLocalSearchParams } from 'expo-router';

import { CalculateScreen } from '@/screens/calculate-screen';

export default function Calculate() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <CalculateScreen masjidId={id} />;
}
