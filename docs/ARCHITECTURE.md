# Architecture

How the app is built and why. See also the [database](schema.sql), [design](DESIGN.md), and how [LED boards](LED-BOARDS.md) and [monthly timetables](MONTHLY-TIMETABLES.md) are read.

## Shape

```
UI (Expo Router screens) ──> stores/hooks ──> RefreshCoordinator ──> AlertPort (native)
                                   │                │         └────> WidgetPort (native)
                                   ▼                ▼
                            TimetableStore ──> PrayerEngine (pure) ──> ResolvedDay
                              (SQLite)              │
Scanner (native) ──> ScanDraft ──> review ──> Validator ──> save
```

Three rules carry most of the safety:
1. **One resolver.** Home, reminders, Ramadan, Qibla and widgets all read `ResolvedDay`. Nothing else works out a time.
2. **A scan cannot save.** The scanner returns a draft. Only the review screen's save, through the validator, writes a confirmed day.
3. **User choices and fitted values are different columns.** A refit cannot overwrite a setting the user picked.

`src/core` (zone, engine, validator, alert planner, table parser) is pure TypeScript: no React, database, native calls or clock. A lint rule enforces it.

## Technical decisions

| Decision | Why | Rejected |
|---|---|---|
| Expo SDK 58, New Architecture, development builds | The app has its own native code, so Expo Go cannot run it | |
| iOS 16.4+, Android 10+ (API 29) | SDK 58 needs iOS 16.4. Older Android adds alarm and widget cases with few users | Android 7+ |
| `expo-sqlite` with hand-written SQL migrations and typed repositories | The constraints are the safety net and should be readable | Drizzle ORM |
| Times are whole minutes from 00:00 of the masjid's service date and may pass 1439 | After-midnight Isha and an Iqama across midnight sort correctly with no special cases | `HH:mm` strings |
| One `zone` module owns every timezone conversion | An unknown timezone fails loudly instead of silently becoming UTC | Date libraries used across the code |
| The phone's own timezone data | A bundled copy would go stale in an offline app, and disagreeing with the phone's clock would confuse people. A phone with old data is an hour off where rules have just changed; its own clock is wrong there too | Bundled timezone data |
| `adhan` 4.4.6 with its rounding off, and polar resolution always set | We round once, at the end. Rounding twice costs a minute, and the library leaves polar times undefined by default | Our own astronomy code |
| Offsets are the confirmed instant minus the calculated instant | Clock changes cancel out | Subtracting wall-clock times |
| Hijri from a bundled Umm al-Qura table, plus the user's offset | Phones' own calendars vary by version | `Intl` Islamic calendar |
| `expo-notifications` for reminders, with our own small receiver for timezone and clock changes | It replaces by ID and survives a restart, but ignores timezone changes | Notifee (archived) |
| iOS widget in SwiftUI through `@bacons/apple-targets`; Android widget is our own RemoteViews module | `expo-widgets` has no Android timeline or countdown | `expo-widgets` |
| Qibla uses true heading on iOS, and magnetic heading plus bundled WMM2025 declination on Android | Works offline and can be tested | Magnetic north only |
| Release Android builds have no `INTERNET` permission | "No network calls" is enforced by Android, not promised | Trusting each dependency |
| English and Arabic from the start, with start/end layout only. Changing language restarts the app | Adding right-to-left later is expensive | |
| Our own seven-segment reader in shared C++; Vision (iOS) and bundled ML Kit (Android) for print | Measured: see [LED boards](LED-BOARDS.md) | Tesseract; ML Kit for LED digits |
| React Native Skia for the opening animation | It adds about 14 MB. It is loaded only when the opening will play, and if it fails the app opens without it | |
| Release APKs come from GitHub Actions, started by a version tag | Free for a public repository. The signing key is in a separate job that runs no npm code | EAS Build |

## How a time is chosen

For one masjid, date and field, the first of these that exists:
1. A change made for that date only.
2. A confirmed day.
3. A confirmed rule: a published method the user chose to follow, or an Iqama rule.
4. An estimate: calculated with the user's settings, or fitted ones where the user chose none, plus an offset taken from confirmed dates.
5. Pure calculation, when there is no confirmed history.

- **Which offset:** interpolated between the confirmed dates on either side; outside that range, the nearest. "Nearest" also considers the same season in earlier years, because the leftover error is mostly seasonal.
- **Inconsistent offsets** (spread over 2 minutes): the confirmed times are interpolated in UTC with seasonal adjustment, and marked low confidence.
- **Iqama gap:** taken whole from one confirmed date, never averaged. It is added in real elapsed minutes. A fixed rule uses its clock time.
- **Adhan changed for one date:** if that prayer's Iqama has no change of its own and its rule is a gap, the Iqama moves by the same number of minutes, on confirmed days too. A fixed Iqama stays put. The whole day is validated before it is saved.
- **Jump warning (over 15 minutes):** compares each date's difference from calculation, so normal seasonal drift and clock changes never trigger it.
- **Confidence** falls with the age of the nearest date, the fit error and the number of confirmed dates. The screen shows words and the source date, not a percentage.

On two real boards with three dates each, every date was predicted from the other two. 34 of 35 times were within 1 minute and all within 2. Copying the nearest saved date instead was up to 54 minutes out. That is six photos, both boards in South India, with no clock changes or high latitudes, so it supports the method but does not prove it.

## Rules about times

Changing any of these changes someone's prayer times. Open an issue first.

**Estimates**
- An estimate is labelled and marked wherever it is shown, including a missing Fajr Adhan.
- The app never learns from its own guesses. An estimate the user confirms is saved with a mark (`fromEstimate`) and is not used to work out others. Typing over it removes the mark.
- With no location, only saved times are shown: no estimates and no Qibla.
- When the sun gives no true Fajr or Isha, the time stays blank and the app says why, unless the user chose a high-latitude rule.

**Entering times**
- The number pad preselects the usual AM or PM for each prayer. That is the only thing ever filled in, never the hour or minute.
- Adhan times must be in strict order.
- A time that could not be read from a photo stays empty. It is filled from an estimate only if the user asks.
- If a board's date can't be read, the day the user was on is used, and the screen says so.
- With several months on one page, each table is matched to its month from the sun's times, and only when one answer fits them all. Otherwise the user picks.

**Calculation**
- Times round to the nearest minute. The Singapore method rounds up, as its authority does.
- Umm al-Qura's Isha, 30 minutes later in Ramadan, is an option. It is on by default only for masjids in Saudi Arabia and never changes saved times.

**Following a published method**
- It is offered only when a timetable has a location, at least 7 dates and all five prayers, no time is more than 2 minutes out, and the difference is steady to within 1 minute. A near miss is never offered.
- The app shows the differences and always asks. The masjid's usual added minutes are kept, or Maghrib and Fajr could show earlier than it prints them.
- These times have their own source, `rule`, and are not marked as estimates. Saved dates still come first.
- An Iqama with one clock time or one gap becomes a rule. One that keeps changing gets no rule, only its printed times.

**Friday**
- A board's single Jumu'ah time is the Khutbah. Jumu'ah Salah is optional and hidden by default. There is one Jumu'ah for each masjid for now.
- The Dhuhr Adhan reminder stays, and the Dhuhr Iqama reminder becomes a Khutbah reminder.
- An estimated Khutbah that would fall before Dhuhr is left out, with the reason, unless the masjid has a saved date where it did.

**Dates**
- The Hijri day changes at Maghrib by default. The user can move the date by up to 3 days for local moon sighting. That also moves when Ramadan starts and ends in the app.
- After midnight, Home still shows last night's Isha as current and counts down to Fajr.

## Reminders

- The ID is `masjidId|serviceDate|alert`, so rescheduling replaces in place.
- **Android:** version 13 and later use `USE_EXACT_ALARM`, which is given at install. Version 12 uses `SCHEDULE_EXACT_ALARM`, which the user switches on. Without either, Android may hold a reminder for up to an hour, and the widget shows no countdown. Android shows its alarm sign while a reminder is waiting.
- **iOS** holds 64. We use 63 plus one "open the app" alert just before they run out. With all ten prayer alerts on, that is about 6 days.
- Each refresh plans, compares with what is waiting, and replaces matching IDs first. It then frees only as many slots as the new alerts need, latest first. A failure leaves the masjid's other alerts in place.
- On a change of masjid the old one's alerts are cancelled first. A failed cancel is recorded, shown in diagnostics and tried again.
- iOS sounds must be under 30 seconds, so a full Adhan cannot play as a notification.

## Photos and privacy

- A photo is kept with its day, without location data, and erased when no saved day uses it.
- The LED reader takes pixel values as stored. Converting to sRGB first makes small boards worse.
- Cropped photos are saved in full quality. Saving them at 0.95 cost more times than cropping did.
- Deleting a masjid erases its rows and photos for good. A deleted date stays as a hidden row.
- There is no place search in the app: it would need the internet, and Google's terms don't allow keeping the results. "Find in Google Maps" opens the Maps app, and the user pastes the location back.

## The opening

It plays the first time the app starts each day, ends with a tap, and never plays after a reminder, a widget or a link. Settings can make it play on every start. It does not play with a screen reader on, and with Reduce Motion the finished sentence fades in once. Coming back to an app left open is not a start.

That setting and "Crop new photos" are small files beside the database, so they are not in backups.

## Known risks

| Risk | Response |
|---|---|
| A misread digit is saved as a real prayer time | Draft-only scanner, confidence for each cell, order and jump checks, the photo beside each value |
| Few real photos: 9 of 4 LED board models, 2 printed timetables | [Photos are the most useful contribution](../CONTRIBUTING.md) |
| Android battery managers delay or stop alarms | Alarm-clock delivery and a diagnostics screen; not yet tested on a range of phones |
| Google Play may refuse `USE_EXACT_ALARM`, which it accepts only from alarm and calendar apps | A Play build could go back to the switch |
| A board's own clock or date is wrong | The date is a suggestion the user confirms |
| iOS widgets go stale after several days unopened | Seven days of entries, then an "open to refresh" state |
