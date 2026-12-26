# Milestone 4, part 2: reading a monthly timetable

Status on 2026-12-25: reading and parsing are done and tested on this Mac. The screens are in `src/screens/monthly` and are tested with Jest on the fixtures only; they have not run in the app on either platform.

**These are published timetables from the web, not photos from the owner.** The "photos" were made by a program from the published pages. ML Kit, the Android engine, was measured the same day: see below.

## How it works

1. `modules/text-reader` returns the words in a photo with their positions: Apple Vision on iPhone, bundled ML Kit on Android.
2. `src/core/monthly` flattens the page from the words alone, finds rows and columns, and proposes what each column is.
3. The user confirms the month and every column.
4. `parse` gives a time per day and prayer. Cells it is not sure of are read again as enlarged crops, then parsed once more.
5. A cell is only `read` when it agrees with its neighbours and its prayer. Everything else is `unsure` and has to be shown empty. Nothing is corrected.

## A real photo

The owner's photo of a printed calendar (Malayalam headings, two days to a row, curved page, print showing through, no month name; 1336 × 1230) read with Apple Vision: 96 of 96 printed times right, which is 186 of 186 day and prayer pairs. All six columns were proposed correctly from the times alone, with low confidence. It failed at first because "01-02" was not understood; rows for several days were added for it, so this is not an independent result. The words are kept in `fixtures/malayalam_phone.json`, without the picture.

On Android the same photo gave 174 of 186, none wrong, 12 empty.

### In the app, same photo

- **iPhone simulator:** photo to 31 days ready with nothing to correct; saved; Home shows them.
- **Android emulator:** 28 days ready, 3 needed a look (two unclear times on 3 and 4 December, and the 31st, whose number was not read). Closing the app in the middle lost nothing.
- Since then: one typed time covers all the days on its printed line, and the last line gets its date from the one above.

## A page with three months

The owner's second photo (Malayalam calendar, end of October, November, December, three days to a row, Dhuhr first, beside other print). The Android emulator, cropped in the app first:

- All three tables were found and given the right months from the sun alone. All six columns were proposed correctly.
- October and December together: 50 days, 44 ready at once, 6 needed a look (Dhuhr unclear on one line, for example). 42 saved; the two dates that had times were kept.
- Missing Iqamas were confirmed for all 50 days in one tap; those looked at were the saved gap after the printed Adhan.
- With Apple Vision's words in the tests: 74 of about 80 days ready, and every saved time equals the print. The parser was adjusted on this photo, so neither result is independent.

## Android (ML Kit, bundled model)

Measured on the Pixel 8 Pro emulator, 34 generated photos and the owner's one, both looks. Parsing was tuned on Apple Vision's words, not on ML Kit's.

| | Right | Silently wrong | Empty |
|---|---|---|---|
| Photo | 4,711 of 4,847 (97.2%) | 1 | 135 |
| WhatsApp | 3,275 of 4,661 (70.3%) | 1 | 1,385 |

- Wrong: one Fajr Iqama by 15 minutes, on the day it changes (`alhuda_phone`, 15 November), and one sunrise by 2 minutes.
- Most of the empty cells are in five WhatsApp copies (`dulwich`, `reading`, `wrightstreet`, `alhuda`, `ycc`) where the table was barely found. A sharper photo is the answer there.
- The second look fills merged cells, but on ML Kit it also empties a few that were right, because the two readings differ.
- Speed on the emulator: 10 s for the first look at 35 photos, 67 s with the second. Not measured on a phone.

## Result

17 timetables from 17 sites: 10 UK (one is a school, one an academic centre) and 7 US. None from anywhere else. Each in three versions: the clean page, a 12 MP photo (turned, blurred, uneven light), and a "WhatsApp" photo (curled page, stronger angle, shadow, 1600 px, strong JPEG). Words come from Apple Vision on macOS 27.3, through the same Swift file the iPhone uses. The truth comes from each PDF's own text, or was typed by eye (Mecca, AlHuda, Raleigh, and all merged cells).

| | Clean | Photo | WhatsApp | All | Silently wrong | Empty |
|---|---|---|---|---|---|---|
| Tuned on, 8 timetables | 2579 of 2648 | 2579 | 2599 | 97.6% | 0 | 187 |
| **Locked, 9 timetables, scored once** | 1760 of 2013 | 1878 | 1744 | **89.1%** | **2** | 655 |
| The same 9 after fixing what that showed | 1760 of 2013 | 1977 | 1928 | 93.8% | 0 | 374 |

The third row is not independent: those 9 have now been tuned on too. The honest number for a new timetable is the second row.

By field, all three versions:

| | Fajr | Sunrise | Dhuhr | Asr | Maghrib | Isha | Fajr Iqama | Dhuhr Iqama | Asr Iqama | Maghrib Iqama | Isha Iqama |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Tuned | 99.3% | 99.8% | 99.4% | 99.3% | 98.6% | 99.3% | 76.6% | 100% | 100% | 98.4% | 100% |
| Locked, scored once | 89.0% | 87.6% | 88.7% | 90.3% | 89.6% | 89.7% | 88.2% | 85.7% | 87.9% | 92.4% | 91.4% |

- **The 2 wrong times**: Sunrise 6:38 and 6:36 read as 6:58 and 6:56. Several days were misread the same way and vouched for each other. Such runs are now compared with the rest of the month.
- **Whole pages left empty**: the clean Muslim Center page (Gregorian day numbers unread, so the dates could be a week off), Croydon's photo (opening hours beside the table were taken for a day column; fixed), and half of Sutton's WhatsApp photo (fixed).
- **Fajr Iqama** in the tuned set is low because two pages print it as sideways words over the whole month.
- **Columns**: on the locked pages with a table found, all 233 proposals over the three versions were right. On the tuned pages 211 of 218 were.
- **How locked it was**: the split was made by hand before any parsing, and the parser never ran on the locked half. But the pages had been seen as pictures, and their truth tables prepared, before the code was frozen.

Made-up pages from the milestone 0 spike (all used for tuning):

| | Clean | Photo | WhatsApp | Silently wrong |
|---|---|---|---|---|
| 10 pages, Latin digits | 97.7% | 98.1% | 96.8% | 1 (Sunrise one minute off) |
| of these, the spike's weak spot: horizontal rules only, with change rows (`f4_held`) | 340 of 341 | 340 | 340 | 0 (the spike had 4.5%) |
| 2 pages, Arabic digits | 94.1% | 78.3% | 37.7% | 1 (Isha one minute off) |
| 2 pages, Persian/Urdu digits | refused | refused | refused | 0 |

## Limits

- **One minute off can go unseen.** Printed times are rounded, so a neighbour one minute away proves little. In a test with planted errors, the checks caught 18% of one-minute errors, 83% of two-minute and all three-minute ones. Such cells need the user's eye.
- **Persian and Urdu** are refused. Vision has no 4 for them and returns 2 or 3. The refusal looks for Persian code points, Urdu letters, or almost no 4 on the page.
- **Arabic digits** work on iPhone only. WhatsApp-quality pages come back mostly empty. ٢ and ٣ get mixed up, so an Iqama column with two times that differ only there is left empty.
- A page without weekdays and with few day numbers gets no dates. Its rows have to be dated by the user.
- PDF pages are not read. Handwriting, two months in one row, and cells with two times were not tested. Two photos of one month are tested on made-up words only.
- Vision on iOS 16 to 26 may read differently from macOS 27.

## To check on Android

The module compiles against the real ML Kit 16.0.1 and Expo classes (with one stub for a React Native base class), but Gradle has not built it and nothing has run. The test file is not compiled yet.

1. Build the reader's test app, then copy the photos to an emulator and read them. `:text-reader` is the module's Gradle name.

   ```sh
   (cd android && ./gradlew :text-reader:assembleDebugAndroidTest)
   adb install -r modules/text-reader/android/build/outputs/apk/androidTest/debug/text-reader-debug-androidTest.apk
   D=/sdcard/Android/data/com.saffawwal.textreader.test/files/monthly
   adb shell mkdir -p $D && adb push <photos>/. $D
   adb shell am instrument -w com.saffawwal.textreader.test/androidx.test.runner.AndroidJUnitRunner
   adb pull $D <results>
   MONTHLY_TOKENS=<results> npx jest src/core/monthly/samples
   ```

   Photos are named `<sample>_<photo>.jpg`, as in `src/core/monthly/fixtures`. The last command prints the score and writes `.boxes.json` files.
2. For the second look, push `<results>` back, run the last three commands again, and compare.
3. Watch for: silently wrong times; whether ML Kit's confidence is comparable (below 0.5 counts as unsure); 1 read as I or l; small print on a 4096 px page; speed and memory.
4. In the merged release manifest, no `INTERNET`, no `ACCESS_NETWORK_STATE`, and no `TransportBackendDiscovery` service. The module removes that last one, so ML Kit does not try to schedule its usage reports. Read a photo in the release build and look for a `SecurityException`.

## Fixtures

`src/core/monthly/fixtures` holds words, second looks and truth as JSON, each with its source address. E-mail and web addresses and long numbers are blanked. The images are not in the repo.
