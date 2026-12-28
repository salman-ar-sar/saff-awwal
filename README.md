# Saff Awwal · صفّ أوّل

**Your masjid's own prayer times, on your phone, offline.**

Saff Awwal means "first row". It is a free, open source app for Android and iPhone, in English and Arabic.

<p>
  <img src="docs/screenshots/today.png" width="19%" alt="Today: the next Adhan in large figures, then every Adhan and Iqama">
  <img src="docs/screenshots/dates.png" width="19%" alt="Dates: a calendar with saved and estimated days marked differently, with Hijri dates">
  <img src="docs/screenshots/add-times.png" width="19%" alt="Adding a day: times filled in by the app are blue, dashed and labelled Estimate">
  <img src="docs/screenshots/compare.png" width="19%" alt="Comparing a timetable with a published method before following it">
  <img src="docs/screenshots/today-arabic.png" width="19%" alt="Today in Arabic, laid out right to left">
</p>

> **Early version.** It has been tested on Android emulators and an iPhone simulator, and not yet on a range of real phones. The Android app is under [Releases](https://github.com/salman-ar-sar/saff-awwal/releases); there is no iPhone download yet. Please check its times against your masjid's before you rely on them.

## Why

Most prayer apps calculate times from your location. Your masjid may not use those times. Two masjids a few streets apart can differ by several minutes, because of the method they follow, minutes added for caution, or a printed calendar the committee has used for years. And no calculation can tell you the Iqama: one masjid waits 10 minutes after the Adhan, the next waits 25, another uses a fixed clock time.

So this app starts from the other end. The board on your masjid's wall is the truth, and the app copies it.

## What it does

- **Copies your masjid's times.** Type them, photograph the LED board, or photograph the printed timetable for the whole month. You check everything before it is saved.
- **Estimates the days you haven't entered**, from the days you have. An estimate is always labelled, and has its own colour and a dashed outline.
- **Knows the Iqama**, as a clock time or as minutes after the Adhan. It can fill in a new day from the days you saved before.
- **Spots a known method.** If your timetable matches a published calculation method on every date, to within 2 minutes, the app shows you the differences and asks whether to follow that method. It never switches by itself.
- **Reminds you** at the Adhan, or some minutes before the Iqama.
- **Keeps several masjids**, with Jumu'ah, Ramadan times, the Hijri date (which you can move for local moon sighting), the Qibla and home screen widgets.
- **Works offline.** No account, no ads, no tracking. The Android release build does not even have permission to use the internet. See [PRIVACY.md](PRIVACY.md).

## What it will not do

- Show a guess as if it were your masjid's time.
- Save anything from a photo without your review. A time it can't read clearly is left empty.
- Give a religious ruling. If the app and your masjid disagree, follow your masjid.

## What we know, and don't

| | Result | Limits |
|---|---|---|
| Reading LED boards | 96 of 106 times right, 10 left empty, none wrong | 9 photos of 4 board models, also used while building it. Expect less on other boards. White LED, dot-matrix and TV boards are not supported yet. |
| Reading printed months, on Android | 97% of 4,847 times right, 1 wrong | Mostly photo-like copies made from UK and US timetables, not real photos. Pictures sent through WhatsApp do much worse: 70%, with the rest left empty. |
| Matching a published method | 5 of 10 printed timetables matched one; a year of a masjid with its own times never did | Needs a good location. A town centre a few kilometres away can hide a match. |

Not checked yet: real phones of many makes, a fluent reader's review of the Arabic, and screen readers by ear. [You can help](CONTRIBUTING.md) with all three.

## Build it

You need Node 22 or later, and Android Studio or Xcode.

```bash
git clone https://github.com/salman-ar-sar/saff-awwal.git
cd saff-awwal
npm install
npx expo run:android   # or: npx expo run:ios
```

Expo Go can't run it, because the app has its own native code. Version tags build a signed APK and put it under [Releases](https://github.com/salman-ar-sar/saff-awwal/releases): see [Releasing](docs/RELEASING.md). To build one yourself for your phone (64-bit ARM):

```bash
npx expo prebuild --platform android
npm run android:serve-release -- --no-serve
```

That APK is signed with a debug key. It is for testing only.

## How it is made

React Native, Expo and TypeScript, with SQLite on the phone. Times are worked out by [adhan-js](https://github.com/batoulapps/adhan-js). The code that decides which time to show is plain TypeScript in `src/core`, with no database, screen or clock in it, so it can be tested thoroughly.

- [Architecture](docs/ARCHITECTURE.md), with the rules about times and the reasons
- [Design](docs/DESIGN.md)
- How [LED boards](docs/LED-BOARDS.md) and [monthly timetables](docs/MONTHLY-TIMETABLES.md) are read
- [What changed in each version](CHANGELOG.md)

**Written with AI.** Most of this code was written by AI models (Claude), directed and tested by a person. That is why there are so many tests, why the limits above are spelled out, and why outside review is so welcome, above all of anything that affects a prayer time.

## Licence

[MIT](LICENSE). Data and libraries by others are listed in [NOTICES.md](NOTICES.md).
