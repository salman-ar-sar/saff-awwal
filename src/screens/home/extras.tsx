import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Notice } from '@/components/notice';
import { useLocale } from '@/i18n';
import { SuggestionNotice } from '@/screens/iqama/suggestion';
import { RamadanCard } from '@/screens/ramadan/ramadan-card';
import { useReminders } from '@/services/reminders-hook';
import { reminderOffer } from '@/services/reminders-phone';
import { spacing } from '@/theme';

import type { Home } from './use-home';

/** What Home shows under the day, in either view. One question at a time. */
export function HomeExtras({ home }: { home: Home }) {
  return (
    <>
      <RamadanCard masjid={home.masjid} />
      {home.suggestion ? <SuggestionNotice masjidId={home.masjid.id} suggestion={home.suggestion} /> : home.saved && <ReminderOffer />}
    </>
  );
}

/** Once, and only after the masjid's own times are saved. The phone's own question comes later, on the reminders screen. */
function ReminderOffer() {
  const { t } = useLocale();
  const { phone } = useReminders();
  const [answered, setAnswered] = useState(reminderOffer.answered);
  if (answered || phone?.permission !== 'unasked') return null;
  const answer = () => {
    reminderOffer.answer();
    setAnswered(true);
  };
  return (
    <Notice>
      <AppText>{t('reminders.offer')}</AppText>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, paddingTop: spacing.sm }}>
        <Button compact variant="secondary" title={t('reminders.offer.open')} onPress={() => { answer(); router.push('/reminders'); }} />
        <Button variant="quiet" title={t('reminders.offer.later')} onPress={answer} />
      </View>
    </Notice>
  );
}
