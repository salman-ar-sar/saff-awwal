import { Platform } from 'react-native';
import { IOSReferenceFrame, SensorType, useAnimatedReaction, useAnimatedSensor } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { headingFromYaw } from './compass';

const EVERY = 100; // ms
const CONFIG = { interval: EVERY, iosReferenceFrame: IOSReferenceFrame.XMagneticNorthZVertical, adjustToInterfaceOrientation: false };
const ios = Platform.OS === 'ios';

/** The phone's own motion sensors, which need no permission. They run for as long as this is on the screen. */
export function MotionCompass({ onHeading }: { onHeading: (magnetic: number) => void }) {
  const { sensor } = useAnimatedSensor(SensorType.ROTATION, CONFIG);
  useAnimatedReaction(
    () => sensor.value,
    (now) => {
      // All zeros is no reading: before the first one, and always on a device without a compass.
      if (now.qx === 0 && now.qy === 0 && now.qz === 0 && now.qw === 0) return;
      scheduleOnRN(onHeading, headingFromYaw(now.yaw, now.interfaceOrientation, ios));
    },
    [onHeading],
  );
  return null;
}
