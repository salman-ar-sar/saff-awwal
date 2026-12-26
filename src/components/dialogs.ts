import { Alert } from 'react-native';

import type { Translate } from '@/i18n';

/** The phone's own dialog: familiar, and already right for VoiceOver, TalkBack and Arabic. */
export function confirm(o: { title: string; body?: string; confirm: string; cancel: string; destructive?: boolean; onConfirm: () => void }) {
  Alert.alert(o.title, o.body, [
    { text: o.cancel, style: 'cancel' },
    { text: o.confirm, style: o.destructive ? 'destructive' : 'default', onPress: o.onConfirm },
  ]);
}

export function showFailure(t: Translate, what: 'save' | 'delete' | 'action') {
  Alert.alert(t(`error.${what}.title`), t(`error.${what}.body`), [{ text: t('action.close') }]);
}
