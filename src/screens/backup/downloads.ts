import { requireOptionalNativeModule } from 'expo-modules-core';

/** modules/clock-changes. Android only. */
export const downloads = requireOptionalNativeModule<{ save(name: string, mime: string, text: string): Promise<void> }>('Downloads');
