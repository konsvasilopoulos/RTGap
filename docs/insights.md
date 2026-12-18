# Orbit 1.17.0 · Reading the desktop results

Research and education only. Independent scientific review and observed usability testing are pending.

## 1. [Time and BED](https://konsvasilopoulos.github.io/RTGap/index.html?lang=en#time)

Choose the initial elapsed duration and an extension from zero to ten days. Click the plot or use the extension selector with the keyboard. The vertical line and circles mark the table's extension. The horizontal axis is **additional days**. The ordinate is **additional loss in Gy BED**. Each curve uses a paired K and onset from the [time model notes](time-comparison.md). Overlapping values can conceal lines, so consult the numerical rows. The examples never read dates or prescriptions from the case. A zero value means no extra loss under that time model. The output is not a dose to deliver.

## 2. Sensitivity of the displayed schedule

Load a missed-fraction example and click **Sensitivity** in the result summary. The heading identifies the preview, suggestion or explicit selection. The new view holds both calendars and all physical doses fixed. For each row and test value it computes EQD2 of the displayed course minus EQD2 of the original course, applying the same parameter to both. The primary tumour and each OAR are shown separately, with OARs indexed in input order.

| Row | Tests around current input |
|---|---|
| Tumour α/β | ×0.6, ×1, ×1.6 |
| Dprolif, when active | ×0.67, ×1, ×1.33 |
| Tₖ, when active | −7, 0, +7 days with a zero floor |
| Each OAR α/β | ×0.67, ×1, ×1.33 |

These are RTGap grid settings. The dot marks the central test. Bars span the sampled values with zero at the centre of a common symmetric scale. Calculations precede rounding. The endpoints need not be monotonic. The tests do not define clinical uncertainty bounds or probabilities. When varying α/β, Dprolif in EQD2/day stays fixed, so the implied K can change. Existing LQ or LQL and repair assumptions remain active. Since 1.18, both fixed-course views use the displayed option. The separate decision summary evaluates the RTGap suggestion. The stability percentage compares automatic decision keys across scenarios, including no recommendation. It does not measure endorsement of a manual choice. The [literature comparison](alpha-beta-comparison.md) remains a separate fixed-example exercise.

## 3. Compact summary

Compare the two columns against the same original plan. With just the uncompensated course there is one column. The tumour rows show changes in BED and EQD2. The late tissue is chosen by greatest signed percentage change in the displayed course, with the same tissue index in the uncompensated column. This is not a ranking of toxicity risk. Use the tissue view to check every endpoint. Preview and selection labels, warnings, expanded view and report controls remain available. Interactive charts are desktop-only and are not added to the PDF.

## 4. [Source guide](https://konsvasilopoulos.github.io/RTGap/index.html?lang=en#guide)

Choose a profile, then tumour α/β, time parameters or late effects. The local guide filters the existing catalogue by explicit profile links, scope and parameter. Each answer includes its source, context and limitations. A generic late tissue assumption is shared across profiles. An empty result means no matching record. Breast and prostate alternatives retain separate citations. A comparison button appears only where examples are implemented. No generated estimates, patient uploads or automatic changes to the case. Following an external link leaves RTGap. See [evidence limits](parameter-evidence.md).

## Reproduction

Build with python web/build.py. Set CHROMIUM to the browser executable and run python validation/orbit_insights.py and python validation/orbit_desktop.py. The checks cover 26 profiles × 3 topics, 6 durations × 11 extensions × 3 time models, keyboard and pointer input, both languages, offline state preservation and an alternative schedule. The independent single-level LQ fixture checks 15 sensitivity cells per schedule. It does not independently validate LQL, BID, brachytherapy, multilevel calculations, published estimates or patient outcomes.
