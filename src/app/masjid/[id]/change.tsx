import { router, useLocalSearchParams } from 'expo-router';

import { ChangeScreen } from '@/screens/editor/change-screen';
import { readDate } from '@/screens/editor/read-date';

const goBack = () => (router.canGoBack() ? router.back() : router.replace('/'));

export default function Change() {
  const { id, date } = useLocalSearchParams<{ id: string; date?: string }>();
  return <ChangeScreen masjidId={id} date={readDate(date)} onSaved={goBack} />;
}
