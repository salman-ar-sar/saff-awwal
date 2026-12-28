# Contributing

Thank you for helping. You don't need to write code: a photo of your masjid's board or a correction to the Arabic is worth as much.

## Without code

- **Times are wrong.** Open a "Wrong time" issue. This is the most important kind.
- **A board or timetable that won't scan.** Open a "Board or timetable" issue with the photo. Issues are public, so crop out people, phone numbers and anything private first. By posting it you agree that the project may keep it as a test.
- **Arabic.** Terms we are unsure of are marked `REVIEW` in `src/i18n/ar.ts`. An issue with your suggestion is enough.
- **Your phone.** Tell us the model, and whether reminders arrive on time when the phone has been idle overnight. Some makers delay them.

## Rules that don't bend

Prayer times are religious timings, so these come before everything else:

1. Never invent, default or silently round a time. If the app doesn't know, it says so.
2. An estimate is labelled wherever it is shown, and the app never learns from its own estimates.
3. Nothing read from a photo is saved until the user has checked it.
4. No network calls, analytics, accounts or remote files.
5. Changes to how a time is worked out need a source (a published timetable or standard) and a test. Open an issue first. Questions of fiqh are not settled in a pull request; the app offers a choice instead.

## Set up

```bash
npm install
npx expo run:android   # or: npx expo run:ios
```

Read [ARCHITECTURE.md](docs/ARCHITECTURE.md) and `src/core/types.ts` first.

| Folder | What is in it |
|---|---|
| `src/core` | Times, estimates, checks and timetable reading. Plain TypeScript only. Time zones only in `src/core/zone`. |
| `src/data` | The database. SQL lives only here. |
| `src/services`, `src/alerts` | Joins the two; reminders |
| `src/screens`, `src/components`, `src/theme` | What you see |
| `src/app` | Routes only |
| `src/i18n` | Every word, in English and Arabic |
| `modules`, `targets`, `plugins` | Native code: board reader (C++), text reader, widgets, clock changes |

`ios/` and `android/` are generated. Don't edit or commit them.

## Before a pull request

```bash
npm run typecheck
npm run lint
npm test
```

- Put tests beside the code. A bug fix comes with a test that fails without it.
- Add every new word to both `en.ts` and `ar.ts`. Say so if the Arabic needs a reader.
- Use start and end, never left and right. Look at the screen in Arabic, in dark mode and at the largest text size.
- If people will notice the change, add a line under "Unreleased" in [CHANGELOG.md](CHANGELOG.md).
- Never change a released database migration. Add a new one.
- Please ask before adding a dependency. New ones must be open source and work offline.
- Keep each pull request to one thing, with screenshots if it changes a screen.

AI tools are welcome. You are still responsible for what you send: read it, run it, and say in the pull request what you checked on a device.

The board photos used for testing aren't ours to publish. Without them, `modules/board-reader/cpp/test/run_tests.sh` runs its unit tests and skips the photos.

By contributing you agree that your work is under the [MIT licence](LICENSE), and to the [code of conduct](CODE_OF_CONDUCT.md).
