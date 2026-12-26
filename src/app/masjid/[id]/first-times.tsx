import { useLocalSearchParams } from 'expo-router';

import { FirstTimesScreen } from '@/screens/first-times-screen';

export default function FirstTimes() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <FirstTimesScreen masjidId={id} />;
}
