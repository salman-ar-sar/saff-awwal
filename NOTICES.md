# Data and software by others

The app lists these too, under Settings, "Sounds and credits".

| What | Source | Licence |
|---|---|---|
| Towns and cities (`src/core/place/cities.generated.json`) | [GeoNames](https://www.geonames.org/), changed: shortened and reformatted | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Lettering in the opening (`assets/opening.png`, `tools/opening`) | [Arabic Book Editorial Marks](https://github.com/baalwi-heritage/arabic-book-editorial-marks) and [Arabic Honorific Ligatures](https://github.com/baalwi-heritage/arabic-honorific-ligatures) by Ba Alawi Masters Heritage Trust, changed: letters cut, joined, resized and arranged into a new sentence | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Drawing the opening | [React Native Skia](https://github.com/Shopify/react-native-skia), with Google's [Skia](https://skia.org) | MIT; BSD 3-Clause |
| Prayer time calculation | [adhan-js](https://github.com/batoulapps/adhan-js) | MIT |
| Magnetic north | World Magnetic Model 2025, NOAA NCEI and British Geological Survey | Public domain |
| App framework | Expo, React Native and the packages in `package.json` | Mostly MIT; see each package |
| Reading printed timetables, Android only | Google ML Kit text recognition, bundled in the app and run on the phone | [Google's ML Kit terms](https://developers.google.com/ml-kit/terms). **Not open source.** |

The bell sound is made by `scripts/build-sounds.mjs` and is covered by this project's licence.

**Test data.** `src/core/engine/fixtures` and `src/core/monthly/fixtures` hold prayer times from published timetables, each with its source. They are used only to test the app and are not part of it. Phone numbers, names and other words the tests don't need have been blanked out. If one is yours and you'd like it removed, please open an issue.
