import { useLocalSearchParams } from 'expo-router';

import { RamadanSettingsScreen } from '@/screens/ramadan/settings-screen';

export default function RamadanSettings() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <RamadanSettingsScreen masjidId={id} />;
}
