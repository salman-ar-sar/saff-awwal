# OCR feasibility: results and decision


## What we know

**Daily LED boards: feasible, not yet proven.** Real photos, single run of frozen code, reproduced by the orchestrator.

| Held-out photos | Times right | Confident but wrong | Placeholders, clocks or dates shown as times |
|---|---|---|---|
| New board model (1 photo) | 10 of 12 | 0 | 0 |
| Known models (4 photos) | 50 of 52 | 0 | 0 |

**Added later the same day:** a ninth photo from the owner (Insat, 22 December, close up), run once on unchanged code: 14 of 14 times right with both the frozen and the tuned reader. The tuned reader got the date; the frozen one missed it. Same board model as before, so it doesn't show how new models will do.

For comparison, given our cell positions on all 8 photos (102 fields), Apple Vision read 48 from the raw photos and Tesseract 17.

**Monthly timetables: plumbing works, real accuracy unknown.** There are no real samples, so every figure is from generated images.

| Held-out generated phone photos | Fields right |
|---|---|
| Latin digits | 81% (Vision), 79% (ML Kit) |
| Latin digits without the one layout that broke the parser | 99.7%, 95% |
| Arabic-Indic digits | 99% (Vision), 92% (own model prototype, needed on Android) |
| Persian/Urdu digits | 42% (Vision), 67% (own model) |

About 4.5% of held-out Latin fields were wrong with no flag, all from that one layout. Warnings alone are not enough: review has to be built around it.

## Decision (record 15)

| Job | iOS | Android |
|---|---|---|
| LED digits | Own 7-segment decoder, one shared C++17 core, no OpenCV | Same core |
| Printed Latin digits | Apple Vision | Bundled ML Kit Latin, app has no `INTERNET` permission |
| Arabic-Indic digits | Apple Vision | Own small digit model |
| Persian/Urdu digits | Own small digit model | Own small digit model |
| Labels and headers | Vision for Arabic and Latin, as a cross-check | Latin only; otherwise by position and order |
| Table grid | Apple's table model on iOS 26+, own grid below | Own grid |

- **Tesseract is dropped.** It was far worse on digits and adds several MB.
- **ML Kit is Android only.** That avoids its iOS metrics and the simulator build problem the old app had. Google documents that it sends usage metrics. With the internet permission removed, recognition was identical on 24 of 24 images and nothing crashed.
- **The shared core** also does perspective correction and grid detection, so that part is tested on both platforms by one set of photos on this Mac. Apple's table model, Vision and ML Kit still need their own device tests.

## Rules the review screens must follow
1. Layout by position is a guess. The daily screen shows which row was read as which prayer.
2. Monthly import always asks the user to confirm the column mapping before any row is shown.
3. A value below the confidence threshold is shown empty beside its photo crop, not prefilled.
4. A detected date is a suggestion. The save button names the date it will save to.
5. Persian/Urdu digit pages open with every cell marked for checking until the model is proven.

## M4 order of work
Daily LED first, then Latin monthly, then Arabic-Indic, then Persian/Urdu. Each has its own accuracy figure. The photo set is split by board model or masjid into tuning and locked test halves, and the gate uses the locked half.
