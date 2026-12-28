# Decision log

| Date | Decision | By |
|---|---|---|
| 2026-12-25 | Clean rewrite. `masjid-times` is read-only and consulted only for business logic. | Owner |
| 2026-12-25 | M0 approved; M1 starts. | Owner |
| 2026-12-25 | A board's single Jumu'ah time is the Khutbah. Jumu'ah Salah is an optional field, hidden by default because most masjids don't show it. One Jumu'ah per masjid in Phase 1. | Owner (one-Jumu'ah limit: orchestrator default, not answered) |
| 2026-12-25 | When a board shows no Fajr Adhan, offer the app's estimate. It must be labelled and visibly marked everywhere, and is never learned from. Expected to be rare. | Owner |
| 2026-12-25 | No import from the old app. The new app has its own ID and installs beside it. | Owner |
| 2026-12-25 | New design approved: "The front row" (docs/design-review/DIRECTION.md). "The day line" is kept as a second Home view, chosen in Settings; front row is the default. One app, one colour system: only Home changes with the setting. | Owner (both, approved), orchestrator (setting, not tabs) |
| 2026-12-25 | The number pad preselects the usual AM or PM for each prayer. It is visible and can be changed. This is the one exception to "never default a time": it sets the half of the day, never the hour or minute. | Owner |
| 2026-12-25 | Home hides AM/PM when it is the usual half for that prayer and shows it otherwise, such as Isha after midnight. Screen readers always hear it. | Owner |
| 2026-12-25 | Latitude and longitude are optional and hidden by default. The add form leads with name and place. A bundled offline city list fills country, timezone and approximate coordinates. With no location at all, the app shows saved times only: no estimates, no Qibla. | Owner (optional, hidden), orchestrator (city list) |
| 2026-12-25 | No Google Places search inside the app. Google's terms do not allow storing place names or keeping coordinates past 30 days, and it needs a paid key and internet access. "Find in Google Maps" opens the Maps app; the user copies the location and pastes it back. | Owner |
| 2026-12-25 | When the sun gives no true Fajr or Isha, a calculated start leaves it blank and says why. Choosing a rule for these dates is an edge case for later, not M1. | Owner |
| 2026-12-25 | The app is named **Saff Awwal**, صفّ أوّل, "first row". Never "Saff al-Awwal" (that means "row of the First"). App ID `com.saffawwal.app`. The repo folder keeps its name. Trademark, domain and native-speaker checks are due before release. | Owner (name), orchestrator (ID) |
| 2026-12-25 | Use the phone's own timezone data, not a bundled copy. A bundled copy would go stale in an offline app, and disagreeing with the phone's clock would confuse people. Risk: a phone with old data is an hour off where rules just changed (Havana, Winnipeg and Inuvik since 2026-11-01). Its own clock is wrong there too. Mention it in diagnostics (M3). | Orchestrator |
| 2026-12-25 | M1 approved. Local commits allowed, no remote. Scanning (M4) is built next, before M2 and M3. | Owner |
| 2026-12-23 (old thread) | Iqama reminder: 0 to 30 minutes before, 1-minute steps, wording "10 min to Dhuhr Iqama at 12:45". | Owner |
| 2026-12-23 (old thread) | Estimated days keep the exact Iqama gap. | Owner |

Where the new brief differs from the old thread, the new brief wins: Jumu'ah is a fixed clock time (was a gap from Dhuhr), and the Suhoor cutoff defaults to 0 minutes before Fajr (was 30).

## Outside review, 2026-12-25
Gemini Helium (12 findings) and DeepSeek V4.1 Flash (10). Accepted and fixed in this package, except:

| Finding | Outcome |
|---|---|
| Helium: `expo-notifications` cannot use Android alarm-clock delivery | Rejected. The 58.1.12 source calls `setAlarmClock()`. |
| DeepSeek: allow equal Adhan times, e.g. Maghrib = Isha | Not changed. The brief requires strict order. |
| DeepSeek: add cascading deletes | Not changed. Rows are never hard-deleted; the schema now says so. |
| DeepSeek: back up photos and audio with the database | Partly. The brief excludes photos. Custom sounds are left out too, and a missing one falls back to the default and is reported. |

## Defaults I will use unless told otherwise
- Deleting the active masjid: the dialog asks which masjid becomes active. Deleting the last one cancels all alerts, clears the widget and returns to the welcome screen. App settings stay.
- Deleting a masjid erases every row and photo for good (owner, 2026-12-25). Migration 4 also erases masjids deleted earlier. Single deleted dates still stay as hidden rows.
- Hijri day advances at Maghrib by default.
- Between midnight and Fajr, home still shows last night's Isha as current if it is after midnight, then counts down to Fajr.
- Calculated times round to the nearest minute.
- Confirming an estimate saves it as confirmed, but marked as such and left out of settings fitting, so the app never learns from its own guesses.
- Board scanning (owner asked for it before M2 and M3, 2026-12-25):
  - A time the reader is not sure of stays empty and is marked. It is never guessed or filled from an estimate unless the user taps to ask for one.
  - A scan never saves by itself. The user sees the photo and the times, then saves.
  - If the board's date cannot be read, the day the user was on is used, and the screen says so.
  - The photo is kept with its day, without location data, and is erased when no saved day uses it.
  - The reader takes pixel values as stored. Converting photos to sRGB first makes small boards worse.
- Owner said on 2026-12-25 to carry on through all remaining milestones without stopping for approval at each gate. Gates that need the owner's photos, timetables, devices or a human reviewer stay open and are reported as open.
- Friday: the Dhuhr Adhan reminder stays, and the Dhuhr Iqama reminder becomes a Khutbah reminder with the same lead time.
- Owner's answers, 2026-12-25:
  - Umm al-Qura Isha +30 minutes in Ramadan is an option. On by default only for masjids in Saudi Arabia; off elsewhere. It applies to calculated times, never to saved ones.
  - The Singapore method rounds calculated times up to the next minute. Every other method rounds to the nearest.
  - Iftar du'a: "Dhahaba al-zama'...", Sunan Abi Dawud 2357, with Arabic, translation and source. The exact Arabic text is checked against a published source before it ships.
  - Adhan sounds: look for openly licensed recordings and show the owner the choices. The chime is used until one is approved.
- Hijri date (owner, 2026-12-25): shown on Home and on every day of the calendar. The user can move it by up to 3 days either way for local moon sighting. The change is per masjid and stays for all dates until changed. Moving it also moves when the app thinks Ramadan starts and ends.
- An estimated or fixed-rule Khutbah that would fall before Dhuhr (often just after the clocks change) is left out with the reason, unless the masjid has a saved date where it was before Dhuhr. Saved times and one-day changes are always shown.
- Without permission for exact alarms, the Android widget shows the next time without a countdown, because its change can come up to about 10 minutes late.
- Bulk confirming (owner, 2026-12-25): the missing Iqamas of an uploaded timetable can be confirmed in one tap, and so can one day's estimates from Home.
  - A time confirmed this way is saved but keeps a mark (`fromEstimate`). It is never used to work out other estimates, or guesses would confirm themselves. Typing over it removes the mark.
  - An Iqama that is printed but could not be read is never filled in this way.
- Several months on one page: each table is matched to its month from the sun's times, only when all of them together leave one answer. Otherwise the user picks. Months already over start switched off.
- Widgets (owner, 2026-12-25): next prayer; the whole day across the screen; a slim line (Android only); a table. All read one snapshot.
- The crop screen keeps 44 dp free at the sides, because Android takes a drag that starts nearer the edge for "back".
- Following a method (owner, 2026-12-26): when a timetable matches a published calculation method and the user confirms it, the timetable is not saved. The masjid is saved as following the method, and only the Iqamas are taken from the page.
  - A match needs a location, at least 7 dates, all five prayers, and no single time more than 2 minutes from the method (owner, 2026-12-26). The difference must also be steady: within 1 minute of the same whole minutes every day. It works from a month's timetable or from daily boards, always shows the differences, and always asks. Those added minutes are kept, or Maghrib and Fajr could show earlier than the masjid prints them. A near miss is never offered.
  - Tested on real timetables: 5 of 10 printed pages match a method, and no month of East London Mosque's does. Where one month matched, the rest of the year came within 2 minutes (Singapore, Waterloo, Dubai).
  - Two printed calendars from Kerala differ: one is Karachi, the other has Fajr at 19.5° and Isha at 18°, which no published method does. Taking it for Karachi would show Fajr 6 to 7 minutes late.
  - Times from a confirmed method are not marked as estimates. They have their own source, `rule`. Saved dates and one-day changes still come first.
  - Where the sun does not get low enough, Fajr and Isha stay blank unless the user chose a high-latitude rule. Moonsighting Committee is the exception: its own seasonal rule is part of the method.
  - An Iqama with one clock time or one gap becomes a rule. Where it changed once, the later one is the rule and the other dates keep their printed time. One that keeps changing gets no rule, only its printed times.
  - The user can keep the timetable instead, and can stop following the method later.
- The opening (owner, 2026-12-26): the launch mark fills its front row, then the Imam's words "أتموا الصف الأول فالأول" are written in Thuluth. It plays the first time the app starts each day, ends with a tap, and never plays after a reminder, a widget or a link.
  - The lettering is made from Ba Alawi Masters Heritage Trust's artwork (CC BY 4.0), credited in the app and in `NOTICES.md`. How it was made: `tools/opening`.
  - React Native Skia draws it, with the owner's agreement. It adds about 14 MB to the Android app. It is loaded only when the opening will play, and if it fails the app opens without it.
  - The owner has confirmed that the lettering and its vowel marks were checked (2026-12-26).
  - With Reduce Motion the finished sentence fades in once. With a screen reader on it does not play.
  - Settings can make it play on every start instead (owner, 2026-12-26). The choice is a small file beside the database, because it is needed before the database opens, so it is not in the app's backup files.
  - After a reminder is tapped, the app knows it from the forwarding activity every tap goes through, not only from the later broadcast (2026-12-28).
  - A start means the app was not already running. Coming back to an app left open does not play it.
- Exact alarms (owner asked for a fix that needs no switch or battery setting, 2026-12-28): Android 13 and later use `USE_EXACT_ALARM`, which is given at install. Before, Android could hold each reminder up to an hour unless the user turned on "Alarms & reminders". Android 12 still needs that switch.
  - Google Play accepts this permission only from alarm and calendar apps. A Play build may have to go back to the switch.
  - Android shows its alarm sign in the status bar while a reminder is waiting.
- New photos open in the crop screen (owner, 2026-12-28), one after the other when several are chosen. Settings can turn it off. The choice is a small file, like the opening's, and is not in backups.
  - Measured on the 9 LED boards (4 runs each): whole photo 113.5 of 116 times right, cropped 112 to 112.5. The reader finds a board by itself, so cropping mostly helps printed pages. Cropped photos are saved in full quality, because saving them at 0.95 cost more times than the crop.
- F-Droid is dropped (owner, 2026-12-26): the app has closed Google libraries, which it does not accept.
- Release APKs are built by GitHub Actions from a version tag, not by EAS (2026-12-27): free without a monthly limit for a public repository, and no Expo account. The signing key is in a separate job that runs no npm code.
