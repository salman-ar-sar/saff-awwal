const fs = require('fs');
const path = require('path');
const { withDangerousMod } = require('expo/config-plugins');

// The app never uses the network. Debug builds need it to load code from Metro,
// so these are removed from release builds only.
const REMOVED = [
  'android.permission.INTERNET',
  'android.permission.ACCESS_NETWORK_STATE',
  'android.permission.ACCESS_WIFI_STATE',
  'android.permission.CHANGE_WIFI_MULTICAST_STATE',
  'android.permission.ACCESS_LOCAL_NETWORK',
];

module.exports = function withOfflineRelease(config) {
  return withDangerousMod(config, [
    'android',
    (mod) => {
      const dir = path.join(mod.modRequest.platformProjectRoot, 'app/src/release');
      const lines = REMOVED.map((name) => `  <uses-permission android:name="${name}" tools:node="remove"/>`);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(
        path.join(dir, 'AndroidManifest.xml'),
        `<manifest xmlns:android="http://schemas.android.com/apk/res/android" xmlns:tools="http://schemas.android.com/tools">\n${lines.join('\n')}\n</manifest>\n`,
      );
      return mod;
    },
  ]);
};
