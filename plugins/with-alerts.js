const path = require('path');
const { AndroidConfig, withAndroidManifest } = require('expo/config-plugins');
const withNotifications = require('expo-notifications/app.plugin.js').default;

const manifest = require('../assets/sounds/manifest.json');

// Reminders are made on the phone. These parts of the notifications package exist only for messages from a server.
const COMPONENTS = {
  provider: ['com.google.firebase.provider.FirebaseInitProvider'],
  receiver: ['com.google.firebase.iid.FirebaseInstanceIdReceiver'],
  service: [
    'expo.modules.notifications.service.ExpoFirebaseMessagingService',
    'com.google.firebase.messaging.FirebaseMessagingService',
    'com.google.firebase.components.ComponentDiscoveryService',
  ],
};
const PERMISSIONS = [
  'com.google.android.c2dm.permission.RECEIVE',
  'android.permission.WAKE_LOCK', // asked for by Firebase; nothing else uses it
  'com.google.android.finsky.permission.BIND_GET_INSTALL_REFERRER_SERVICE', // tells which advert led to an install
  // Asked for by the package's icon badge library. The app shows no badge.
  'android.permission.READ_APP_BADGE',
  'com.sec.android.provider.badge.permission.READ',
  'com.sec.android.provider.badge.permission.WRITE',
  'com.htc.launcher.permission.READ_SETTINGS',
  'com.htc.launcher.permission.UPDATE_SHORTCUT',
  'com.sonyericsson.home.permission.BROADCAST_BADGE',
  'com.sonymobile.home.permission.PROVIDER_INSERT_BADGE',
  'com.anddoes.launcher.permission.UPDATE_COUNT',
  'com.majeur.launcher.permission.UPDATE_BADGE',
  'com.huawei.android.launcher.permission.CHANGE_BADGE',
  'com.huawei.android.launcher.permission.READ_SETTINGS',
  'com.huawei.android.launcher.permission.WRITE_SETTINGS',
  'com.oppo.launcher.permission.READ_SETTINGS',
  'com.oppo.launcher.permission.WRITE_SETTINGS',
  'me.everything.badger.permission.BADGE_COUNT_READ',
  'me.everything.badger.permission.BADGE_COUNT_WRITE',
];

// Android 13 and later give the first one at install, with nothing for the user to switch on. Google Play accepts it only from
// alarm and calendar apps. Android 12 knows only the second, which is the "Alarms & reminders" switch.
const EXACT_ALARMS = [
  { 'android:name': 'android.permission.USE_EXACT_ALARM' },
  { 'android:name': 'android.permission.SCHEDULE_EXACT_ALARM', 'android:maxSdkVersion': '32' },
];

const sounds = Object.values(manifest.sounds)
  .filter((sound) => sound.approved && sound.file)
  .map((sound) => path.posix.join('./assets/sounds', sound.file));

function withoutPush(config) {
  return withAndroidManifest(config, (mod) => {
    AndroidConfig.Manifest.ensureToolsAvailable(mod.modResults);
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(mod.modResults);
    for (const [tag, names] of Object.entries(COMPONENTS)) {
      const others = (app[tag] ?? []).filter((item) => !names.includes(item.$['android:name']));
      app[tag] = [...others, ...names.map((name) => ({ $: { 'android:name': name, 'tools:node': 'remove' } }))];
    }
    return mod;
  });
}

function withExactAlarms(config) {
  return withAndroidManifest(config, (mod) => {
    const { manifest: root } = mod.modResults;
    const names = EXACT_ALARMS.map((permission) => permission['android:name']);
    const others = (root['uses-permission'] ?? []).filter((item) => !names.includes(item.$['android:name']));
    root['uses-permission'] = [...others, ...EXACT_ALARMS.map(($) => ({ $ }))];
    return mod;
  });
}

module.exports = function withAlerts(config) {
  config = withNotifications(config, {
    icon: './assets/android-icon-monochrome.png',
    color: '#4E1423',
    sounds,
    enableRemoteNotifications: false,
  });
  config = AndroidConfig.Permissions.withBlockedPermissions(config, PERMISSIONS);
  return withExactAlarms(withoutPush(config));
};
