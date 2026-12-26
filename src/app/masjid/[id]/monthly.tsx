import { router, useLocalSearchParams } from 'expo-router';

import { MonthlyScreen } from '@/screens/monthly/monthly-screen';

export default function Monthly() {
  const { id, first, resume } = useLocalSearchParams<{ id: string; first?: string; resume?: string }>();
  return (
    <MonthlyScreen
      masjidId={id} resume={!!resume}
      onManual={() => router.replace({ pathname: '/masjid/[id]/timetable', params: { id, ...(first && { first }) } })}
      onDone={() => (!first && router.canGoBack() ? router.back() : router.dismissTo('/'))}
    />
  );
}
