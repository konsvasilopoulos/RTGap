# Changelog

## 1.20.0 · Orbit — 2026-12-24

* The suggestion comes first in the right column, in three lines: what happened, what is suggested, what it costs. Its colour follows the dose per fraction and the prolongation allowance.
* What has to be done next is an open, numbered list for the suggestion, or for the schedule you selected. Warnings are no longer folded.
* One Compare button. Fixed-dose calendars, parameter tests, the 81-combination grid and the probabilistic analysis moved to a separate Research tab. Resume-date scenarios moved to Options, holidays before the start to Schedule.
* Dates are also written in words under every date field. The automatic restart shows the first day on which the department treats, on screen and in the PDF.
* The Greek interface and PDF use a decimal comma and Greek tissue names throughout. Stored names, exports and checksums keep the library names.
* No warning before anything is entered. The last step of the tour points at the visible menu.
* No change to calculation rules, model defaults, feasibility limits or ranking.

## 1.19.0 · Orbit — 2026-12-19

* Isolate entered schedules from suggestions, fallback candidates, recovery estimates and automatic grid selection in both implementations. Retain manual selection and reports. Older custom suggestions require review on import.
* Compare observed courses by date, slot, phase and dose. Report non-evaluable records separately. See the [validation migration notes](validation/README.md).
* Extend the separate research calendar browser to 42 days for eligible fixed-dose weekday courses. Show grouped examples for longer windows without adding them to the automatic decision.
* Distinguish informational percentage warnings from dose-change criteria, link the RCR bladder consensus and locate the worked bowel example. Radiobiological defaults, feasibility limits and rankings of generated courses stay unchanged.
* Add [synthetic regression tests](validation/orbit119/README.md) and bilingual export checks.

## 1.18.0 · Orbit — 2026-12-18

* Prioritise the exported schedule and flag configured automatic-selection thresholds in both languages.
* Align single-parameter and joint fixed-course ranges while retaining automatic decision stability.
* Add [report identity and verified selection restore](docs/REFERENCE.md) to PDF, sheet and JSON. Start source lookup at the current profile.
* No change to schedule ranking, radiobiological defaults or feasibility rules.

## 1.17.0 · Orbit — 2026-12-18

* [Desktop results and sources](docs/insights.md). Plot additional BED loss, explore single-parameter changes for the displayed schedule, compare results in aligned columns and look up sources by profile.
* No change to calculation rules, model defaults or report format.

## 1.16.0 · Orbit — 2026-12-18

* [Compare three time models](docs/time-comparison.md) over 36 fixed duration pairs. Two derived K values and three late toxicity endpoints are reference-only.
* Added four transparent PubMed searches, separate from the case. No change to clinical defaults or the planner.

## 1.15.0 · Orbit — 2026-12-17

* Compare six published tumour α/β estimates across seven fixed examples. Four new citations bring the bibliography to 31 sources. [Methods and limitations](docs/alpha-beta-comparison.md).
* Added independent equation checks and FAST-Forward reproduction tests. No changes to the planner or defaults.

## 1.14.0 · Orbit — 2026-12-17

* Expand evidence for each numeric record in Greek or English. Distinguish model settings, conventions, extrapolations and endpoint estimates.
* Pin numerical inputs and source mappings in desktop checks. No clinical default or calculation changes. See [review limits](docs/parameter-evidence.md).

## 1.13.0 · Orbit — 2026-12-17

* Explore a synthetic missed Friday interactively on the welcome page. The application preserves the original case.
* Search existing site profiles, organs at risk, time estimates and bibliography in either language with Ctrl K or ⌘ K. See [coverage and limitations](docs/REFERENCE.md#orbit-parameter-and-source-search).
* Compare end dates in aligned rows. Preview, suggestion and explicit selection labels follow the same state across the desktop summary, detail, legend and schedule list.
* Respect reduced motion. The calculation engine and default numerical values are unchanged.

## 1.12.1 · Clarity — 2026-12-17

* Mark a missed session in one click. Click again or remove its date below the calendar to undo.
* Leave the reason unset or select machine, acute toxicity or another reason. Previously saved reason codes remain available. The [calendar notes](docs/REFERENCE.md#interruption-calendar) explain how the reason affects the case.
* Show the earliest restart and keep manual dates and restart comparisons together. Confirm off-plan entries and changes that would replace an extra fraction or dose deviation.
* No changes to the calculation rules or case format.

## 1.12.0 · Clarity — 2026-12-16

* Review the prescription, interruption calendar and projected dates together on desktop. Both compact and detailed views remain available.
* Compare EQD2 changes for the targets and organs at risk against each tissue's original plan. Expand the absolute values or compare two options and inspect just the changed EBRT dates.
* Distinguish the selected schedule from the model suggestion in the workspace, PDF and treatment sheet. Confirm a replacement if the selected option is no longer available.
* Try the synthetic missed-Friday example. The separate experimental calendar search only reads eligible cases and cannot select a plan.
* Include the reviewed 1.11.2 candidate fixes below for input validation, prospective BID eligibility, history and final schedule checks. A previously accepted input can now produce an error or an excluded option. Check the original data when reopening a case.
* [Interpretation, limits and reproduction](docs/REFERENCE.md#clarity-desktop-comparison). Research and education only.

## 1.11.1 — 2026-11-23
* Calculate the 2 Gy reference fraction with the selected tissue model, including transitions below 2 Gy.
* Show tumour BED change relative to the prescription, tissue-specific thresholds and parameter sources.
* Add a reproducible retrospective comparison with delivered MR-linac schedules.

## 1.11.0 — 2026-11-17
* Published estimates of the time factor per site, each with its numbered reference: head and neck
  (Withers 1988; Roberts 1994), non-small-cell lung (Koukourakis 1996), bladder (Maciejewski &
  Majewski 1991), cervix onset time (Huang 2012), breast (Haviland 2016), prostate (Vogelius &
  Bentzen 2013). They are offered in step 4 and never applied by default; the default of
  category 1 stays the RCR generic value. Only values read in the source or its abstract are listed.
* Probabilistic analysis: the width of the repopulation rate and of T_k is taken from the published
  95 % confidence interval when the applied value has one; every width is marked "published" or
  "assumed". 2000 draws, with the statistical precision of the shares stated.
* Eight references added to the list (also van Leeuwen 2018, González Ferreira 2015, Hunter &
  Hendrikse 2020).

## 1.10.0 — 2026-11-16
* Own schedule on a calendar: tap a day for one fraction, again for two (BID), once more to clear.
  The schedule is evaluated at once beside the calculated options; it can start from the suggestion.
* Probabilistic analysis (web app): 1000 random draws of tumour α/β, repopulation, T_k and late α/β
  around the entered values; median and 5–95 % range per schedule, share of draws inside the
  department tolerances, and one schedule against another. Fixed seed, three widths of uncertainty.
* Guided tour of the page on a ready example; the open case is put back when the tour closes.
* Validation page (validation.html): self-test and the RadComp comparison calculated live, numbers of
  the Python–JavaScript cross-validation, and the schedules waiting for LQL-Equiv
  (values go into validation/lql_equiv.json).

## 1.9.0 — 2026-11-16
* Input checks on every number and date field. Values that cannot be right (negative or zero doses,
  fractional fraction counts, a resume date before the first fraction, a mistyped year) are refused,
  marked in red and listed above the results, which keep using the previous value. Unusual values
  (for example d above 25 Gy, a BID interval under the RCR 6 h, a tumour α/β outside 0.5–30 Gy) are
  applied and marked in amber.
* A (?) button next to every parameter: hover or keyboard focus shows a short explanation, a click
  opens the full note with what the quantity defines, which RCR rule applies and its references.

## 1.8.0 — 2026-11-14
* The presentation page opens at the start of every visit to the hosted site (once per browser
  session; not in the installed app and not for links that carry a case).
* Accessibility: arrow keys in the calendar and between tabs, focus kept after a tap and inside
  dialogs, spoken status of the decision, calendar days labelled with their state, skip link.
* Print view of the page: case summary, decision and all four result sections on white.

## 1.7.0 — 2026-11-14
* Installable app (PWA): manifest, icons and a service worker, so the hosted app opens offline.
* Backup and restore of all saved cases and the department protocol in one file.
* Compare two schedules side by side: values with the better one marked, both calendars.
* Undo and redo (buttons and Ctrl+Z / Ctrl+Y).
* Presentation page (welcome.html), shown on the first visit to the hosted site.

## 1.6.0 — 2026-11-14
* Department audit of the saved cases: share of courses within the RCR allowance per category,
  table of all cases, CSV export (web app).
* Import of many patients from a CSV file (template included) into the saved cases.
* User guide inside the Documentation panel: five walk-throughs that open ready examples.

## 1.5.0 — 2026-11-14
* LQ-L model as an option (`model: lql`, `lql_dt_factor`, default 2 × α/β; Astrahan 2008): linear
  above the transition dose for every tissue, in both engines, including the hand-check worksheet.
* Before the start: closed days inside the planned course, what they cost, the suggested
  compensation and a comparison of start days (web app).
* Machine-outage list as PDF and CSV. Contact address in the footer.
* 75 Python tests; JavaScript engine cross-validated on 928 cases (6136 schedules), no mismatches.

## 1.4.0 — 2026-11-14
* Machine outage triage: the outage days are applied to every case saved on the device and the
  patients are listed by priority (category, tumour dose at stake) with the suggestion for each
  and the extra weekend or BID sessions the suggestions would need.
* Method, references and self-test moved from the bottom of the page into a Documentation panel;
  the reference pop-up links to the full list.

## 1.3.0 — 2026-11-14
* Web app: read-out tiles, results in four tabs (schedule, options, analysis, report), section
  navigation, first-visit guide, About panel, light/dark theme switch.
* Link that carries a case (no server, no identifying text) and cases saved on the device.
* README shortened; the detailed notes moved to docs/REFERENCE.md.

## 1.2.0 — 2026-11-14
* RCR edition switch: `guidance: rcr2019` (default) or `rcr5_draft`, in the case, the protocol and the
  web app. Draft rules for 1-week and 3-week breast schedules and medulloblastoma; BID on chemotherapy
  days per edition. Site notes for glioblastoma, ependymoma and bladder state both editions.
* SABR resumes on non-consecutive days after an interruption (both editions).
* 69 Python tests; JavaScript engine cross-validated on 651 cases (4323 schedules), no mismatches.

## 1.1.0 — 2026-11-14
* Several interruptions in one course: the prolongation counts over the whole course; earlier
  catch-up fractions (`extra_delivered`) and an earlier change of plan (`plan_change`) are entered.
* Dose errors inside the gap workflow (`dose_errors`): generalised Joiner correction on the regular
  or an accelerated calendar, with same-count alternatives; new decision branch and trace.
* Resume-date scenarios start from the latest interruption and keep the earlier history.
* Department protocol in the web app: save, export, import; per-site values; status of the case
  against the protocol. Protocol files work with the Python command line.
* Treatment sheet for radiographers (PDF).
* Simpler header; advanced inputs fold away with a one-line summary; "?" help for the
  radiobiological terms; copy-summary button; floating decision bar on desktop.
* 63 Python tests; JavaScript engine cross-validated on 428 cases (2879 schedules), no mismatches.

## 1.0.0 — 2026-11-14
First public release.
* Web application in one file (Greek and English), runs offline; PDF report with the input attached.
* LQ engine with repopulation, incomplete repair within a day, dose levels and phases, brachytherapy fractions.
* RCR 2019 site library (26 entries) and decision order; department constraints exclude options with the reason shown.
* Peak 7-day dose indicator, gap cause, opt-in dose-change tolerances, optional category-2 time factors.
* Robustness grid, resume-date scenarios, trade-off map, recoverable share, local-control rule of thumb.
* Hand-check worksheet, built-in self-test (15 published values), retrospective `validate` and `benchmark` commands.
* Python reference package with 54 tests; JavaScript engine cross-validated on 268 cases.
* Licence changed from MIT to AGPL-3.0-or-later with commercial licensing available.

## 0.1 – 0.6 — November 2026
Development versions.
