# Data and software by others

The app lists these too, under Settings, "Sounds and credits".

| What | Source | Licence |
|---|---|---|
| Towns and cities (`src/core/place/cities.generated.json`) | [GeoNames](https://www.geonames.org/), changed: shortened and reformatted | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Prayer time calculation | [adhan-js](https://github.com/batoulapps/adhan-js) | MIT |
| Magnetic north | World Magnetic Model 2025, NOAA NCEI and British Geological Survey | Public domain |
| App framework | Expo, React Native and the packages in `package.json` | Mostly MIT; see each package |
| Reading printed timetables, Android only | Google ML Kit text recognition, bundled in the app and run on the phone | [Google's ML Kit terms](https://developers.google.com/ml-kit/terms). **Not open source.** |

The bell sound is made by `scripts/build-sounds.mjs` and is covered by this project's licence.

**Test data.** `src/core/engine/fixtures` and `src/core/monthly/fixtures` hold prayer times from published timetables, each with its source. They are used only to test the app and are not part of it. Phone numbers, names and other words the tests don't need have been blanked out. If one is yours and you'd like it removed, please open an issue.
