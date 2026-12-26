import { useLocalSearchParams } from 'expo-router';

import { HijriScreen } from '@/screens/estimates/hijri-screen';

export default function Hijri() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <HijriScreen masjidId={id} />;
}
