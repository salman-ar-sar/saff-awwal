# Saff Awwal design

The name is "Saff Awwal", صفّ أوّل ("first row"). Both words are indefinite: no "al-" and no ال in either language.

## Principles
1. **The times are the design.** Nothing on a screen is louder than the times or the one thing to do next.
2. **Say where a time came from.** A time the masjid gave and a time the app worked out never look alike.
3. **Empty is honest.** A missing time is a dash and "Not set". It is never a default, a guess or zero.
4. **Plain and calm.** No ornament, no religious clip-art, no motion for its own sake. Words before symbols.
5. **Everyone reads the same app.** Arabic, large text and screen readers are part of each component, not a later pass.

## Tokens (`src/theme/tokens.ts`)
**Colour:** ink on cool stone, with one lapis accent. Dark is blue-black, not pure black.

| Token | Light | Dark | Use |
|---|---|---|---|
| background / surface | `#F4F6F8` / `#FFFFFF` | `#0F151B` / `#18212A` | Page / cards and fields |
| text / textMuted | `#101820` / `#4A5764` | `#F0F4F7` / `#AEBAC5` | Reading / supporting |
| accent | `#1D4C78` | `#A3C9EC` | Actions and selection only |
| estimate | `#663A7A` | `#DDB9EC` | Estimated times and nothing else |
| warning / danger | `#7A4A00` / `#A2261E` | `#F0C674` / `#FFB3AA` | Can be accepted / must be fixed |

`tokens.test.ts` holds text at 4.5:1 or better and control outlines at 3:1, in both schemes.

**Type:** system fonts (San Francisco, Roboto and their Arabic faces). Sizes 34, 26, 19, 17, 15, 13, with line heights
roomy enough for Arabic. Times are 20 semibold with tabular figures. Text follows the phone's text size.

**Space:** 4-point grid, 16 at the screen edge, 24 between groups. Radii 8, 12, 20. Touch targets at least 48.
Content stops at 640 wide on tablets.

## Component rules
- Screens use components and tokens. No colour, font size or user-visible text is written in a screen.
- **Button:** one `primary` per screen, in the footer on forms. `quiet` for actions in rows. Destructive actions confirm first.
- **TimeCell** shows every time in the app, so an estimate cannot lose its mark: the word "Estimate", plum text, a tinted
  fill, and a dashed outline when it is a field. Setting the time, even to the same value, makes it the user's own.
- **TimePickerSheet** opens blank for an empty field and will not set a half-chosen time. If a time could fall on either side
  of midnight it asks.
- **Problems:** an error sits under its field and in the summary at the top. Warnings have their own "Save anyway" inside
  the notice; pressing Save again never accepts them.
- **Notice** is part of the page. System dialogs are only for losing work, replacing work and failures.
- Colour never carries meaning alone; a word always goes with it.

## Accessibility
- A time reads as one phrase: "Dhuhr Iqama, 12:45 PM, 20 minutes after Adhan". Column headings are hidden from screen readers.
- Picker wheels are adjustable controls, with extra actions to move by 10.
- From 135% text size, Adhan and Iqama stack under the prayer name.

## Arabic
- Only start/end, never left/right. Chevrons are drawn and mirror themselves. Clock digits stay left to right.
- Language and direction change together after a restart, so the app is never half switched.
- Digits are Latin in both languages, like most boards. All Arabic text awaits a fluent reader.
