# Saff Awwal M0: architecture

Status: approved by the owner on 2026-12-25.
Companions: [schema.sql](schema.sql), [interfaces.ts](interfaces.ts), [DECISIONS.md](DECISIONS.md), [OCR.md](OCR.md).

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

`src/core/*` (zone, engine, validator, alert planner, table parser) is pure TypeScript: no React, database, native calls or clock. A lint rule enforces it.

## Decision records

| # | Decision | Why | Rejected |
|---|---|---|---|
| 1 | Clean rewrite in `saff-awwal-private` (called `masjid-times-v2` until 2026-12-27). The old repo is read-only reference. | Owner instruction. | Evolving the old repo |
| 2 | Expo SDK 58 (RN 0.88), New Architecture, development builds. Move to SDK 59 once stable (planned early January 2027), before native work starts in M3. | 59 covers Google Play's August 2027 target. Starting on a beta adds risk for nothing. | SDK 59 beta now |
| 3 | iOS 16.4+, Android 10+ (API 29). | SDK 58 needs iOS 16.4. Old Android adds alarm and widget cases with few users. | Android 7+ |
| 4 | `expo-sqlite` with hand-written SQL migrations and typed repositories. | About 14 tables. The constraints are the safety net and should be readable. | Drizzle ORM |
| 5 | Times are whole minutes from 00:00 of the masjid's service date and may pass 1439. | After-midnight Isha and cross-midnight Iqama order correctly with no special cases. | `HH:mm` strings (caused a 24-hour error in the old app) |
| 6 | One `zone` module owns every timezone conversion, tested against fixed vectors on both engines on device. | The old app hit iOS Hermes timezone crashes and a silent fall back to UTC. We fail loudly instead. If the OS data proves unreliable we bundle tz data behind the same interface. | Date libraries used across the code |
| 7 | `adhan` 4.4.6 with rounding off. We round once, at the end. Polar resolution is always set. | Double rounding costs a minute. The library default leaves polar times undefined. | Own astronomy code |
| 8 | Offsets are confirmed instant minus calculated instant. | Clock changes cancel out, so DST needs no special offset handling. | Subtracting wall-clock times |
| 9 | Hijri from a bundled Umm al-Qura table, plus the user's offset. | OS calendars vary by version. | `Intl` Islamic calendar |
| 10 | `expo-notifications` for scheduling, with our own small receiver for timezone and clock changes. Android reminders use alarm-clock delivery when exact alarms are allowed. | It replaces by ID and survives reboot but ignores timezone changes. Ordinary idle alarms are limited to about one per nine minutes, too coarse for a 5-minute Maghrib Iqama. | Notifee (archived April 2026) |
| 11 | iOS widget: SwiftUI via `@bacons/apple-targets` and an App Group. Android widget: own RemoteViews module with `Chronometer`. | `expo-widgets` needs JS layouts and has no Android timeline or countdown. | `expo-widgets` |
| 12 | Qibla: iOS true heading; Android magnetic heading plus bundled WMM2025 declination. | Offline and testable. | Magnetic north only |
| 13 | Release Android builds remove the `INTERNET` permission. iOS gets a traffic capture before release. | "No network calls" becomes something the OS enforces, not a promise. | Trusting each dependency |
| 14 | English and Arabic from day one, logical (start/end) layout only, language change restarts the app. | Retrofitting RTL is expensive. | |
| 15 | Own 7-segment decoder in shared C++; Vision on iOS and bundled ML Kit Latin on Android for print; own small model for Arabic-script digits. See [OCR.md](OCR.md). | Measured in the spikes. | Tesseract; ML Kit for LEDs; separate Swift and Kotlin decoders |

## How a time is resolved

For one masjid, date and field:
1. Date override.
2. Confirmed day.
3. Estimate: calculate with the user's settings, or fitted ones where the user chose none, then add an offset taken from confirmed dates.
4. Pure calculation when there is no confirmed history.

- **Which offset:** interpolate between the confirmed dates either side; outside that range use the nearest. "Nearest" also considers the same season in earlier years, because the leftover error is mostly seasonal.
- **Inconsistent offsets** (spread over 2 minutes): interpolate the confirmed times, in UTC so clock changes don't distort them, with seasonal adjustment, and mark low confidence.
- **Iqama gap:** taken whole from one confirmed date, never averaged. It is added in real elapsed minutes. A fixed rule uses its clock time.
- **Adhan override:** if that prayer's Iqama has no override of its own and its rule is a gap, Iqama moves by the same number of minutes, on confirmed days too. A fixed Iqama stays put. The whole resulting day is validated before the override is saved.
- **Jump warning (over 15 minutes):** compares each date's difference from calculation, so normal seasonal drift and clock changes never trigger it.
- **Confidence** falls with the age of the nearest date, the fit error and the number of confirmed dates. The UI shows words and the source date, not a bare percentage.

### Evidence from real boards
`spikes/engine/heldout.mjs`: two boards, three dates each, each date predicted from the other two.

| Approach | Within ±1 min | Within ±2 min | Worst |
|---|---|---|---|
| Proposed (fit plus offset) | 34 of 35 | 35 of 35 | 2 min |
| Copy nearest confirmed date | 2 of 35 | 4 of 35 | 54 min |

Limits: six photos, both boards in South India, no DST or high latitude, and I had to fit the coordinates because I don't know them. This supports the method; it does not meet the M2 gate.

## Reminders

- ID is `masjidId|serviceDate|alert`, so rescheduling replaces in place.
- iOS holds 64. We use 63 plus one "open the app" alert placed just before coverage ends. With all ten prayer alerts on, that is about 6 days.
- Each refresh plans, compares with what is pending, and replaces matching IDs first. It then frees only as many leftover slots as the new alerts need, latest first, so the total never passes 64. A failure leaves the masjid's other alerts in place.
- The "open the app" alert has one fixed ID per masjid. Alerts that could not be cancelled are subtracted from the limit.
- On a masjid switch the old masjid's alerts are cancelled first. A failed cancel is recorded, shown in diagnostics and retried.
- iOS sounds must be under 30 seconds, so a full Adhan cannot play as a notification.

## Risks

| Risk | Level | Response |
|---|---|---|
| A misread digit is saved as a real prayer time | High | Draft-only scanner, per-cell confidence, order and jump checks, photo beside each value |
| Too few real photos to trust scanning: 9 photos of 4 board models, 0 monthly | High | Owner supplies samples; M4 can't close without them |
| No iPhone available for M3 and M5 gates | High | Simulator work continues, but those gates stay open |
| Android battery managers delay or kill alarms | High | Alarm-clock delivery, diagnostics, tests on the owner's phone |
| Google Play rejects the exact-alarm permission | Medium | Outside Play the app uses `USE_EXACT_ALARM`. For Play, go back to the user-granted permission; the app works, less precisely, without it |
| Timezone data differs between devices | Medium | Decision 6 |
| Board clock or date is wrong, or has dead segments | Medium | The date is a suggestion the user confirms; low confidence is never prefilled |
| A dependency calls home | Medium | Decision 13 |
| iOS widgets go stale after several unopened days | Medium | Seven days of entries, then an "open to refresh" state |
| Du'a text or Adhan audio lacks a clear source | Medium | Release build fails without an approved source and licence |

## Milestones

Gates are the owner's, unchanged. What each adds in practice:

| | Work | Who | Automated proof | Needs from owner |
|---|---|---|---|---|
| M1 | Scaffold, design system, database, masjids, manual entry, validation, history, copy, EN/AR | Design and Architect: Opus. Data and UI: Sonnet | Migration, constraint and restart tests; offline run on both emulators | Approval of screens |
| M2 | Zone, engine, Iqama, Hijri, home | Opus | DST, polar and midnight vectors; property tests; held-out dates | Real timetables with location |
| M3 | Reminders, diagnostics, sounds | Opus, Sonnet for UI | Fake-clock planner tests; emulator reboot and timezone change | Physical devices, sounds |
| M4 | Daily and monthly scanning, review screens | Opus | Fixed photo set, run in full on every change | 30 boards, 10 monthly |
| M5 | Ramadan, Qibla, backup, widgets | Opus native, Sonnet the rest | Simulated dates, bad-backup set | iPhone, du'a approval |
| M6 | Accessibility, Arabic review, store files | Sonnet, Opus audit | Contrast and label checks | Fluent Arabic reviewer |

Every milestone is reviewed by a separate Opus reviewer and Gemini Helium, plus DeepSeek V4.1 Flash where its different view is useful. I verify findings before acting on them.
