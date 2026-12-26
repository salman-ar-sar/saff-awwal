import { router, useLocalSearchParams } from 'expo-router';

import { EditMasjidScreen } from '@/screens/masjid/masjid-form-screen';

const goBack = () => (router.canGoBack() ? router.back() : router.replace('/'));

export default function EditMasjid() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <EditMasjidScreen masjidId={id} onSaved={goBack} />;
}
