import { useLocalSearchParams } from 'expo-router';

import { EstimatesScreen } from '@/screens/estimates/estimates-screen';

export default function Estimates() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <EstimatesScreen masjidId={id} />;
}
