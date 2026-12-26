import * as Notifications from 'expo-notifications';
import { router, type Href } from 'expo-router';
import { useEffect } from 'react';

import { parseAlertId } from '@/core/alerts';

import { EDIT_ACTION } from './port';

/** The screen to put on top of Home, or null for Home itself. The date is the alert's own: at 00:20 "today" is still last night's Isha. */
export function screenFor(actionId: string, alertId: string): Href | null {
  const ref = parseAlertId(alertId);
  return actionId === EDIT_ACTION && ref?.date ? `/masjid/${ref.masjidId}/timetable?date=${ref.date}` : null;
}

function open({ actionIdentifier, notification }: Notifications.NotificationResponse) {
  // Handled once: otherwise it would run again the next time the app's screens are rebuilt.
  Notifications.clearLastNotificationResponse();
  if (actionIdentifier !== EDIT_ACTION && actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;
  const { identifier } = notification.request;
  const screen = screenFor(actionIdentifier, identifier);
  router.dismissTo('/');
  if (screen) {
    router.push(screen);
    // Android leaves the notification in place after a button.
    void Notifications.dismissNotificationAsync(identifier).catch(() => {});
  }
}

/** Call in a component that is only shown once the navigator is, such as Navigation in src/app/_layout.tsx. */
export function useAlertTaps(): void {
  useEffect(() => {
    const first = Notifications.getLastNotificationResponse(); // the tap that started the app
    if (first) open(first);
    const later = Notifications.addNotificationResponseReceivedListener(open);
    return () => later.remove();
  }, []);
}
