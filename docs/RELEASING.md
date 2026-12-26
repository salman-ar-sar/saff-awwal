# Releasing

Checked on 26 December 2026. Store rules change, so open the links before each step.

## 1. The signing key, once

Android only updates an app if the new version is signed with the same key. **If the key is lost, nobody can update; they must delete the app and lose their times.** Make it once, keep two copies outside the computer, and never put it in this repository.

```bash
keytool -genkeypair -v -keystore ~/keys/saff-awwal.jks -alias saffawwal -keyalg RSA -keysize 4096 -validity 10000
```

## 2. A release on GitHub

1. Raise `version` in `app.json` and `package.json`, and set `android.versionCode` in `app.json` to one more than the last release.
2. Run every check in [CONTRIBUTING.md](../CONTRIBUTING.md), then try the build on a real phone: scan, reminders overnight, widget, backup and restore, and an update over the last release.
3. Build:

   ```bash
   npx expo prebuild --platform android
   cd android
   read -rs KEY_PASSWORD
   ./gradlew :app:assembleRelease -PreactNativeArchitectures=arm64-v8a \
     -Pandroid.injected.signing.store.file="$HOME/keys/saff-awwal.jks" \
     -Pandroid.injected.signing.store.password="$KEY_PASSWORD" \
     -Pandroid.injected.signing.key.alias=saffawwal \
     -Pandroid.injected.signing.key.password="$KEY_PASSWORD"
   ```

   Add `armeabi-v7a` to the architectures for older phones.
4. Check it: `apksigner verify --print-certs app-release.apk` must show your certificate, not "Android Debug". `aapt2 dump permissions app-release.apk` must not list `INTERNET`.
5. Tag and publish:

   ```bash
   git tag v0.1.0 && git push origin v0.1.0
   gh release create v0.1.0 saff-awwal-0.1.0.apk --prerelease --notes "..."
   ```

People can then install the APK, or add the repository's address to [Obtainium](https://github.com/ImranR98/Obtainium), which tells them about updates.

## 3. F-Droid

F-Droid builds every app itself and [accepts free software only](https://f-droid.org/en/docs/Inclusion_Policy/). Three libraries in the Android build are not free, so **it cannot be accepted as it is**:

| Library | Comes from | What to do |
|---|---|---|
| ML Kit text recognition | `modules/text-reader` | A build without it. Use a free reader such as Tesseract, measured on the same test pages first, or leave out "Whole month" from photos. The LED board reader is our own code and can stay. |
| Firebase Messaging | `expo-notifications` | Leave it out of the build. The app uses local reminders only, never push. |
| Play services location | `expo-location` | Android's own location service, or leave out "Use my current location". |

Then:

1. Make the free build the second variant, and check it with `./gradlew :app:dependencies | grep -E "gms|firebase|mlkit"`: nothing should be listed.
2. Add the store text and pictures under `fastlane/metadata/android/en-US` and `ar`.
3. Tag a release.
4. Fork [fdroiddata](https://gitlab.com/fdroid/fdroiddata), add `metadata/com.saffawwal.app.yml`, test it with `fdroid build`, and open a merge request. The [submitting guide](https://f-droid.org/en/docs/Submitting_to_F-Droid_Quick_Start_Guide/) has the details.
5. Say openly that the app was written with AI. F-Droid has no settled rule for such apps; [a label for them is being discussed](https://gitlab.com/fdroid/admin/-/issues/641).

**IzzyOnDroid is not an option:** its [policy](https://izzyondroid.org/docs/general/AppInclusionPolicy/) turns away "vibe-coded" apps.

## 4. Google Play

A personal account opened after 13 November 2023 needs [a closed test with at least 12 people for 14 days in a row](https://support.google.com/googleplay/android-developer/answer/14151465) before it can publish. Play also needs a public privacy page ([PRIVACY.md](../PRIVACY.md)), the data safety form, and an app bundle (`bundleRelease`).

Google is also introducing [developer verification](https://developer.android.com/developer-verification) for apps installed outside Play. It has started in Brazil, Indonesia, Singapore and Thailand, and is due everywhere in 2027.

## 5. iPhone

Needs a paid Apple Developer account. Start with TestFlight. Leave the development launcher out of the store build.
