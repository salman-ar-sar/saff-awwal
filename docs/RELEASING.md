# Releasing

Checked on 26 December 2026. Store rules change, so open the links before each step.

## 1. The signing key, once

Android only updates an app if the new version is signed with the same key. **If the key is lost, nobody can update; they must delete the app and lose their times.**

```bash
bash scripts/make-signing-key.sh
```

It makes the key and its password in `~/keys/saff-awwal`, outside this repository, and gives them to GitHub's `release` environment, which only version tags may use. GitHub cannot give the key back, so keep two copies of that folder away from the computer.

## 2. A release on GitHub

1. Raise `version` in `app.json` and `package.json`. Android's own version number is worked out from it.
2. In `CHANGELOG.md`, move what is under "Unreleased" to a heading for the new version, like `## [0.1.1] - 2026-12-28`, and add its link at the bottom. This becomes the release notes. A tag without it stops before the build.
3. Run every check in [CONTRIBUTING.md](../CONTRIBUTING.md), then try the build on a real phone: scan, reminders overnight, widget, backup and restore, and an update over the last release.
4. Commit, push, then tag:

   ```bash
   git tag v0.1.1 && git push origin v0.1.1
   ```

[release.yml](../.github/workflows/release.yml) runs the tests, builds the APK, checks that it cannot use the internet, signs it and publishes it. Versions that start with 0 are marked as a pre-release. To try the build without releasing, press "Run workflow" under Actions; that APK has a debug signature and is only for testing.

People can then install the APK, or add the repository's address to [Obtainium](https://github.com/ImranR98/Obtainium), which tells them about updates.

## 3. F-Droid

Not possible as the app is. F-Droid [accepts free software only](https://f-droid.org/en/docs/Inclusion_Policy/), and three libraries in the Android build are not free: ML Kit (`modules/text-reader`), Firebase Messaging (`expo-notifications`, unused) and Play services location (`expo-location`). IzzyOnDroid's [policy](https://izzyondroid.org/docs/general/AppInclusionPolicy/) turns away apps written with AI.

## 4. Google Play

A personal account opened after 13 November 2023 needs [a closed test with at least 12 people for 14 days in a row](https://support.google.com/googleplay/android-developer/answer/14151465) before it can publish. Play also needs a public privacy page ([PRIVACY.md](../PRIVACY.md)), the data safety form, and an app bundle (`bundleRelease`).

Google is also introducing [developer verification](https://developer.android.com/developer-verification) for apps installed outside Play. It has started in Brazil, Indonesia, Singapore and Thailand, and is due everywhere in 2027.

## 5. iPhone

Needs a paid Apple Developer account. Start with TestFlight. Leave the development launcher out of the store build.
