import { useLocalSearchParams } from 'expo-router';

import { IqamaScreen } from '@/screens/iqama/iqama-screen';

export default function Iqama() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <IqamaScreen masjidId={id} />;
}
