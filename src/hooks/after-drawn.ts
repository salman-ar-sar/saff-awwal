import { Platform } from 'react-native';

/**
 * Runs `leave` once the change just made has been drawn. On Android a screen that closes while its last change is still
 * being drawn crashes the app: react-native-screens holds on to views that the change is moving
 * (software-mansion/react-native-screens#5202, not to be fixed in version 4).
 */
export function afterDrawn(leave: () => void): void {
  if (Platform.OS !== 'android') return leave();
  setTimeout(leave, 100);
}
