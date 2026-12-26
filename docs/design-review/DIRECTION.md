# Direction: the front row

The app is named after the first row of prayer, so the design is a masjid carpet seen from above: places side by side, in straight rows. **Approved by the owner on 25 December 2026.**

## Changed since approval: read this first
No token was renamed or removed. `src/theme/tokens.ts` already has every colour below, and its names are the ones to use.

1. **Home has two views.** The front row is the default. The day line is chosen in Settings. Nothing else in the app differs between them.
2. **An estimated next time looks estimated.** The big number turns `onCarpetEstimate`, gets a 3-wide dashed underline across its full width, and keeps the word “Estimate” beside the prayer's name. The countdown says “in about 12 minutes”. This depends only on the time being shown: a masjid's own Iqama stays white even when that day's Adhan is an estimate.
3. **Headings line up with times.** In every times column, headings and times sit in boxes of one fixed width, 2.75 × the time's font size whatever its weight, and both align to the box's physical **right** edge. It is the same in English and Arabic. An estimate chip grows outwards by its own padding and never moves the digits. `day-table.tsx` already does this.
4. **Home hides the usual AM or PM.** Usual is AM for Fajr and Sunrise, and PM for the rest. Show it when the time is not in the usual half or falls on the next day. Screen readers always hear it. The editor and keypad follow point 5.
5. **The keypad preselects AM or PM** from the prayer and the hour typed, until the user taps AM or PM themselves:

   | Field | Preselected |
   |---|---|
   | Fajr, Sunrise | AM |
   | Dhuhr, Khutbah, Jumu’ah Salah | AM for 10 and 11, otherwise PM |
   | Asr | PM |
   | Maghrib | AM for 12, otherwise PM. Northern winters have Maghrib at 3 PM |
   | Isha | AM for 12, 1, 2 and 3, otherwise PM |

   Iqama fields follow their prayer. Hour and minute always start blank. `resolvePicked` still decides which night a time belongs to.
6. **Keypad typing.** Digits push in from the right: 6, 1, 6 gives 6:16 and 1, 2, 4, 9 gives 12:49. The first key replaces an old value. Next follows board order (Fajr Adhan, Fajr Iqama, to Isha Iqama, then Sunrise and Khutbah), sets the time and moves on. With nothing typed it moves on without setting anything. An impossible time says why and stays.
7. **Exact location is three rows, not two tiles:** Find in Google Maps, Use my current location, Paste location. Under the first, one small line shows exactly what will be sent: “Opens Google Maps and searches for “Palm Grove Masjid, Vadakara””. It is built from the same name and town as the search itself.
8. **Paste location** opens a sheet. See its section below.
9. **Settings has a new row, “Today screen”**, where the view is chosen.
10. **Android has its own rules.** See “Android” below.

## The signature
Between the Adhan and the Iqama, a line of light grows along the front row from the middle outwards, the way a row fills behind the imam. At the Iqama it reaches both edges.
- 21 places. Lit places = `2 × ceil(11 × elapsed ÷ gap) − 1`, from 1 to 21. It is symmetrical, so Arabic needs no mirroring.
- Before the Adhan, or with no Iqama time, the row is unlit.
- It is hidden from screen readers. The words above it say the same thing exactly.
- It appears on Home and Welcome, and nowhere else in motion. The icon and widgets use it still.

## Colour
| Token | Light | Dark | Use |
|---|---|---|---|
| page (`background`) | `#FAF7F7` | `#130E10` | Background |
| surface / well (`sunken`) | `#FFFFFF` / `#EFE8EA` | `#221A1D` / `#2E2428` | Groups and fields / pressed, tracks |
| text / muted | `#1D1316` / `#6A5A5F` | `#F8F1EF` / `#BCADB0` | Reading / supporting and past times |
| line / control | `#E2D8DB` / `#8B787E` | `#382C31` / `#8E7C82` | Hairlines / outline of a missing time |
| accent / onAccent | `#7A2338` / `#FFFFFF` | `#FFD9CA` / `#3A0F1B` | Actions and selection |
| accent soft | `#F7E6EA` | `#3F1D27` | The field being filled in |
| band | `#F4E4E8` | `#33191F` | The next prayer's row |
| carpet, top to bottom | `#4E1423` to `#7A2338` | `#31101A` to `#5F1C2E` | Front row, day line, Welcome, the masjid in use |
| onCarpet / countdown (`onCarpetSoft`) | `#FFF6F1` / `#FFDCCB` | `#FFF6F1` / `#FFD9CA` | Text on the carpet |
| onCarpetEstimate | `#AEE1EF` | `#AEE1EF` | An estimated time on the carpet |
| light, top to bottom | `#FFF6EF` to `#FFD3BE` | `#FFF6EF` to `#FFCDB6` | The lit line |
| estimate / soft | `#1C5F78` / `#E3F0F4` | `#8FD0E4` / `#15303A` | Estimated times only |
| warning / soft | `#7A4A00` / `#FBF0D9` | `#F0C674` / `#33280E` | Can be accepted |
| danger / soft | `#B3261E` / `#FBE9E7` | `#FF9E92` / `#3F1A17` | Must be fixed |

Warm is the masjid's, cool is the app's guess. `node check-contrast.mjs` calculates every pair: text is 4.7:1 or better, control outlines 3.9:1 or better. It now covers the day line and an estimate on the brightest part of the carpet.

## Type
System fonts: San Francisco and Roboto with their Arabic faces. Tabular figures for every time.

| Style | Size / line / weight |
|---|---|
| Next time | 116 / 112 / 600, tracking -5. Shrinks to fit, and does not grow with text size |
| Screen title | 34 / 39 / 700 |
| Next prayer, countdown | 24 / 30 / 600 and 500 |
| Field time | 23 / 27 / 600 |
| Table time | 21 / 27, Adhan 400, Iqama 600 |
| Body | 17 / 23, names 500 |
| Supporting / smallest | 15 / 20 and 13 / 18. Tab labels are the system's own |

Arabic line heights are 1.25 times these. No text goes below 12.

## Space and shape
4-point grid, 20 at the screen edge (16 on Android), 24 between groups. Tiles that belong together sit 3 apart, like places in a row, with only the outer corners rounded (12, groups 16, sheets 28). Anything you press to act is a full capsule, 54 high (56 on Android), or a compact one 48 high. The one exception is joined action tiles: two or three ways to do the same job, side by side, outlined, 72 high, icon over words, because three capsules do not fit on one line. Touch targets are at least 44 on iOS and 48 on Android. The carpet always runs edge to edge.

## What can be pressed
Anything you press has a shape you can see. Colour alone never means "press me".

| Look | In code | Use it for |
|---|---|---|
| Filled capsule | `Button` primary | The one thing the screen is for. One on a screen |
| Outlined capsule, with an icon where that helps | `Button` secondary | Every other action, on any background except the carpet |
| Outlined red capsule with the bin | `Button` danger | Deletes or discards. Last on its page or in its row |
| Joined outlined tiles, icon over words | `ActionTiles` | Two or three ways to do the same job. One above the other at large text sizes |
| Row with a chevron | `ListRow` | Opens another page |
| Words with a down chevron | `Touch` and `Chevron` | A value that opens a choice: masjid, date, Hijri date |
| Icon in a circle | `IconButton` raised | Signs everyone knows: earlier, later, close, add |
| Light or glass capsule | `Button` light, glass | On the carpet and over photos only |
| Bare words | `Button` quiet | Only the answer that changes nothing, beside a shaped button: Cancel, Not now, No thanks |

## Estimates
Always the word, the cool colour and a dashed line together, at every size, including the big number and widgets. A single estimate in the front row's table is a dashed, tinted chip. When a whole day is estimated, the word goes under each prayer's name, each time gets a dashed underline, and one line says which saved date it came from. In widgets the word has its own line under the number, so a long prayer name still fits.

## Motion
- Welcome: the row fills once, 900 ms, ease-out.
- Front row: each new pair of places fades in over 300 ms.
- Day line: the light moves once a minute, without a glide. The countdown changes by the minute, never by the second.
- Next prayer changes: 250 ms cross-fade.
- Keypad: the active outline moves to the next field in 150 ms.
- Reduce Motion: no fades and no fill; everything appears in its final state.

## App icon
A full-width line of light, the front row it falls on, and one row behind, on carpet red. It reads at 40 points. See `frames/icon.png`.

## The day line
The second Home view. The same carpet, turned upright: a strip (the runner) down the start side of the day, with the light crossing it at the present moment. The data, wording rules and header are the front row's. Frames: `dayline-*`, `android-dayline-*`.

**Header.** “Asr Iqama at 4:05” at 24, then the countdown at 44/51/700, shrinking to one line. When the time is an estimate, both the time and the countdown turn `onCarpetEstimate` with a dashed underline, and the countdown says “about”.

**Runner.** 52 wide, edge to edge, on the start side. 44 wide below a screen width of 390, where the gap between columns also drops from 14 to 8. The page sits beside it with one 24 corner.
- Each block is one clock hour, filled with `unlit`, 2 apart. The hours divisible by 3 are labelled at 13/600 in `onCarpetSoft`, in the user's 12 or 24-hour clock. A label is left out if the light would touch it or its block is under 20 high.
- Each Adhan to Iqama window is a bar, 14 wide and at least 8 high. The running one is bright from its Adhan to now. If either end is an estimate, the bar is dashed.
- Now is a full-width line of light, 6 high.
- Before the first row and after the last, the runner fades and is not to scale. The light may go at most 22 beyond either row.

**Rows** sit at their Adhan, in time order, with Sunrise and Khutbah among them in muted 15. The next prayer has the same `band` as the front row's table. A row's estimate is a dashed underline with the word beside the name, because there is no room for the chip.

**Scale, and prayers close together.** One scale for the whole day, chosen so the day fills the space, but never less than 30 an hour; below that the page scrolls. Two rows are never closer than 36. Where they would be, that stretch is drawn taller, and its hour blocks grow with it. The blocks are what keep it honest: a taller block is still one hour.
```
k      = the scale (points per minute, at least 0.5) at which Σ max(rowHeight, gap × k) fills the height
y(i+1) = y(i) + max(rowHeight, gap × k)
y(t)   = straight line between the two rows around t
```
Place each row by its own number `i`, never by asking `y(t)` for its time. A Khutbah at the same minute as the Dhuhr Adhan then still gets its own row.
At large text `rowHeight` is the measured height of the row above the gap, Adhan and Iqama stack under the name, the runner is 60 wide and the page scrolls.

**Screen readers** get the same rows as the front row, in time order. The runner is hidden from them.

## Choosing the view
In Settings, after Masjids. It is named after the tab it changes. Two cards side by side in one radio group, each with a drawing 92 high made from views and tokens, not an image, so it follows light, dark and right-to-left. At large text the cards stack.

| | English | Arabic, draft |
|---|---|---|
| Row | Today screen | شاشة اليوم |
| Default | Front row. The next time, large | الصف الأول. الوقت القادم بخط كبير |
| Second | Day line. The day, to scale | خط اليوم. اليوم كله بمقياس زمني |

It is a setting of the phone, not of a masjid. Widgets do not change with it.

## Paste location
A sheet over Add masjid, using the strings already in the app. The field takes focus, so the system's own Paste appears; no clipboard permission or package is needed. It reads the text as soon as it changes.
- **Understood:** a tick and “About 0.8 km from the centre of Vadakara. Check this looks right for your masjid.” The distance is calculated on the phone from the town already chosen. With no town chosen, show the coordinates only. “Use this location” becomes active.
- **More than 50 km away:** the same line in `warning`. It can still be used. The 50 is my proposal.
- **Not understood:** a `danger` outline, the reason, and what to copy instead. The button stays inactive.

New wording: “Opens Google Maps and searches for “{query}”.” / «يفتح خرائط جوجل ويبحث عن «{query}».» and “About {distance} km from the centre of {town}” / «على بعد {distance} كم تقريبًا من وسط {town}». Arabic is a draft.

## Android
Drawn for Android 15 and 16 at 412 × 915 dp. Same colours, type sizes and content; different furniture.

| Part | Rule |
|---|---|
| Edges | The carpet and pages draw behind both system bars. Take every inset from safe-area-context: about 48 above and 24 below on a Pixel, 48 below with three buttons. Light icons over the carpet in both themes |
| Navigation bar | `NativeTabs`: 80 high plus the inset. `backgroundColor` dock, `indicatorColor` accent soft, chosen icon accent, `rippleColor` accent at 12%, `labelVisibilityMode="labeled"` |
| Top bar | 64 high, 48 back arrow, 22/28/500 title beside it. Tab screens have a 32/40/600 title and no bar. Home's masjid row is 56 high |
| Adding times | The "Add times" button under the calendar on Dates, as on iPhone. No floating button and no plus in the corner |
| Choices | Joined buttons 48 high, 3 apart, chosen one a filled capsule. This includes AM and PM |
| Sheets | 28 top corners and a 32 × 4 handle. The keypad has no shade, so other times stay tappable. Paste location and other sheets have one |
| Presses | `android_ripple` in the text colour at 12%, clipped to the shape by a parent with the same radius and hidden overflow. No opacity change |
| Touch | 48 × 48 at least. Keypad keys are 50 high |
| Short screens | With less than 660 between the two bars, the big number is 96/92 and there is one row of places, 32 high |
| Arabic | The phone's own Arabic typeface, with this file's 1.25 line height |

**Back** always undoes the last layer: it closes the keypad or sheet, then asks about unsaved changes with the existing wording, then leaves. In the tabs it goes to Today, then leaves the app. If `predictiveBackGestureEnabled` is turned on, retest the unsaved-changes question first.

**Icon.** Background layer: the carpet. Foreground: the line of light and places, running past all four edges of the 108 canvas so a launcher can move it. One-colour version: the same shapes, places at 60% fading to 18%, back row at 16%. Replace `adaptiveIcon.backgroundColor` in `app.json`, now Expo's pale blue, with `#4E1423`. See `frames/android-icon.png`.
