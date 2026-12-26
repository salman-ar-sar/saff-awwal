import { router } from 'expo-router';

import type { Uuid } from '@/core/types';
import { MasjidFormScreen } from '@/screens/masjid/masjid-form-screen';

const goOn = (id: Uuid) => router.replace({ pathname: '/masjid/[id]/first-times', params: { id } });

export default function NewMasjid() {
  return <MasjidFormScreen onSaved={goOn} />;
}
