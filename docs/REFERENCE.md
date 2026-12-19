# RTGap reference

Detailed notes on the model, the decision flow, the case and protocol files and the command line. The short overview is in the [README](../README.md).

LQ-based decision support for **unscheduled interruptions (gaps)** in radiotherapy
and for **dose-per-fraction errors**.

Describe the prescription, the missed days and the tissues of interest, and
`rtgap` builds candidate post-gap schedules **on a real calendar** (weekends,
public holidays, twice-daily slots). For each candidate it reports:

* the time-corrected tumour EQD2 (repopulation after the kick-off time),
* the EQD2 of each organ at risk (late endpoints),
* the change from the schedule as prescribed, plus warnings (RCR category
  limits, BID with d > 2.2 Gy, consecutive BID days, large d per fraction, OAR limits).

> **Not a medical device.** This is a research and educational tool. Every
> parameter must be confirmed by the treating team, and every modified schedule
> must be checked independently before clinical use.

## LQ-L model (1.5)

`model: lql` with `lql_dt_factor: 2.0` (case or protocol key). Above the transition dose
d_T = factor × α/β of each tissue the fraction BED continues along the LQ tangent
(Astrahan, Med Phys 2008): BED = d_T(1 + d_T/(α/β)) + (1 + 2 d_T/(α/β))(d − d_T). Below d_T
nothing changes. For two fractions on one day the incomplete-repair cross term uses the doses
capped at d_T. Doses per fraction are then solved by bisection instead of the closed form. The
Joiner correction stays an LQ result and is flagged as approximate. The default is plain LQ, as in
the RCR guidance and the published examples.

## New in 1.2: RCR edition switch

`guidance: rcr2019` (default, the published 4th edition) or `guidance: rcr5_draft`
(the 5th edition draft for consultation). It is a case key, a protocol key and a
setting of the web app's department card; the report states which was used.
The decision order and categories are the same; the draft adds:

| | RCR 2019 | RCR 5th edition draft |
|---|---|---|
| 1-week breast (≤ 5 fx) | category 2 rules | no extra dose for an interruption; finish within 3 weeks where possible (note) |
| 3-week breast (13–16 fx) | category 2 rules | overall time ≤ 5 weeks (T ≤ 34 d, excludes) |
| Medulloblastoma | category 1 | also total time ideally < 45 d (note) |
| BID on a chemotherapy day | excluded (2019: not on the same day as concomitant chemotherapy) | excluded only if the chemotherapy is not daily or d > 1.5 Gy |

In both editions SABR resumes on non-consecutive days after an unintended
delay, which the calendar now applies. The draft is not final: when the 5th
edition is published the library will be updated against the final text.

## New in 1.1

* **Several interruptions in one course.** Mark every interruption, earlier
  ones too: the prolongation is counted over the whole course from the
  original end date, as the RCR allowance requires. Fractions given outside
  the plan (an earlier Saturday or second fraction) and an earlier
  compensation that changed the rest of the course (`plan_change`) are
  entered so that the delivered course is the real one.
* **Dose errors inside the gap workflow.** A delivered fraction with a wrong
  dose (`dose_errors`) is corrected with the generalised Joiner method
  (BCR eq. 9.3–9.4): the remaining dose and fraction size restore the total
  dose and the sum of squared fraction doses, which brings every tissue back
  together whatever its α/β. The number of fractions is offered rounded up
  (Joiner's rule) and to the nearest integer, on the regular calendar and,
  when that overruns, with weekend days and BID in the RCR order.
* **Department protocol in the web app.** Save the department settings and
  its own values per site as the default for every new case, export them as
  a protocol file for colleagues and for the Python command line, and import
  one. A case file still contains every value used.
* **Treatment sheet for radiographers (PDF).** The remaining fractions with
  date, session, dose per level and blank columns for time given and
  initials, plus the key instructions (new dose and re-plan, BID spacing,
  weekend days) and signature lines.

```yaml
gap:
  missed_dates: [2026-10-14, 2026-10-15, 2026-11-04, 2026-11-05]   # both interruptions
  extra_delivered: [2026-10-17]                                     # Saturday catch-up already given
  dose_errors: [{date: 2026-10-30, dose: 2.6}]                      # given instead of 2.0 Gy
  plan_change: {from: 2026-10-19, n_fractions: 27, dose_per_fraction: 2.05}   # optional
```

### Explicit delivery records

When supplied, `gap.delivered` lists **all** external-beam deliveries before
resumption. Omitting it enables calendar inference. An empty array records
zero deliveries. The web importer accepts dates in YYYY-MM-DD format and
positive numeric reference doses in Gy. Slot and phase count from zero in
the file and from one in the displayed list. For a second same-day fraction
use slot 1 and include slot 0 for that day. A separate dose correction must
identify a unique date and slot. The dose in the original record is then
the intended dose and the correction supplies the actual dose.

Do not combine an explicit list with additional delivery dates or a prior
plan change. The web app rejects these ambiguous combinations. To change
a date in the read-only list, edit and reimport the source file. Verify
the displayed count, phase and dose before interpreting any output.

### BID interval and schedule size

The engine defaults to six hours if the interval is omitted. A supplied
value must be numeric, positive and less than 24 hours. A valid interval
below six hours is retained for historical calculations and excludes
future twice-daily options under [RCR 2019 §5.2, p. 17](https://www.rcr.ac.uk/media/z5jgmrhd/rcr-publications_the-timely-delivery-of-radical-radiotherapy-guidelines-for-the-management-of-unscheduled-treatment-interruptions-4th-edition_january-2019.pdf#page=17).
The engine uses one interval for all same-day pairs. It cannot represent
different actual and future intervals within one case.

In quick entry, n fractions with b BID days need n − b distinct dates.
The builder places the second fractions only on regular treatment days.
If the chosen dates cannot supply b pairs, the app stops and offers
calendar entry. Both manual and calculated dose modes use this check.
For explicit dates, each BID date must occur in the first-slot list.
Use unique dates in each list. The accepted count alone does not establish
clinical or logistical feasibility.

## Case checks in 1.12.0

Use real calendar dates in `YYYY-MM-DD` form in case files. For example, 2026-02-30 is rejected. After a failed import, the desktop app shows an error and retains the previously loaded case.

Specify at most one tumour time rate in each set of overrides. Use `k_bed_per_day` in Gy BED per day or `dprolif_eqd2_per_day` in Gy EQD2 per day. Each must be a finite, non-negative number. Zero is explicit. Providing both in one layer is an error, even if they agree. A case rate replaces either protocol rate, which in turn replaces either site rate. Other inherited parameters such as the kick-off time remain in place unless overridden. Check the warning if a positive rate has no kick-off time. No time correction is applied in that situation.

The final schedule is checked for clashes with recorded deliveries, resumption, closed or unavailable dates, fixed brachytherapy dates and inconsistent slots. Extra fractions are counted from the number of new fractions above the remaining count, independently of the method label. A department schedule that fails a constraint stays visible with its reasons and is excluded from selection. A separate feasible option may still be available.

When no fractions remain and a dose deviation was explicitly recorded in `gap.dose_errors`, the result is `completed_deviation`. Review the recorded and intended doses and the modelled EQD2 change without time correction. There is no prospective recommendation, resumption date or treatment sheet. A different dose in a delivery record alone does not establish an error.

The planner compares a limited set of candidate calendars. The absence of an automatic match does not establish that no feasible calendar exists. These checks cover software behaviour only. The tool is for research and education.

## Orbit parameter and source search
[1.17.0 · Time plot, sensitivity, compact results and source guide](insights.md)

[1.16.0 · Time comparison and late toxicity](time-comparison.md) adds two head and neck model records, three CHHiP outcomes and two sources. Orbit 1.19 includes 89 entries after adding the RCR bladder consensus.

[New in 1.15.0 · Compare tumour α/β estimates](alpha-beta-comparison.md). Four additional sources bring the catalogue to 81 entries. The counts below describe the original 1.13.0 release.

[Parameter-level evidence and review limits in 1.14.0](parameter-evidence.md)

Open **Parameters and sources** in the desktop toolbar or press Ctrl K (⌘ K on Mac). The link on the welcome page opens the same catalogue. Search in Greek or English, with or without accents. Try `prostate alpha/beta`, `προστάτης α/β`, `Dprolif 0,31`, `T_k cervix` or `CHHiP`. Filter by type or by the active site. A search result is a library entry. Check the actual case parameters separately, especially with a local protocol or manual edits.

| Record type in 1.13.0 | Count | Interpretation |
|---|---:|---|
| Profiles | 26 | [Site defaults](../rtgap/data/sites.yaml). Profiles include generic entries and different treatment settings for the same site. |
| OAR | 15 | [Tissue and endpoint references](../web/app.js) used by the OAR picker. Some entries assume a generic late effect. |
| Time estimates | 9 | Site-to-estimate links from seven distinct source IDs. Cervix and bladder each reuse a source across two profiles. |
| Sources | 27 | [Application bibliography](../web/i18n.js), including guidance, a consultation draft, book chapters and papers. The fourth-edition textbook link is a catalogue record. |

These are 77 searchable entries of different kinds. They do not represent 77 independent studies. The 26 profiles contain only four distinct sets of default tumour parameters. In particular 18 profiles share the same K and kick-off defaults. The profile-level references do not establish that each numeric default was fitted to that site. The catalogue marks extrapolation and distinguishes dose lost in BED per day from EQD2 per day. A model value of zero for kick-off is labelled separately. The source record or the paper itself should be reviewed before interpreting a value.

[Search implementation](../web/atlas.js) constructs the index in the browser. Queries are never submitted to a model or automatically applied to the planner. Explicit source links leave RTGap. There is no patient-data integration. Missing evidence should stay missing. A future indexing assistant could propose candidate papers for human review, with population, endpoint, units, uncertainty, source location, reviewer and revision recorded before inclusion.

### Verification

Run `python web/build.py` and `python validation/orbit_desktop.py` with Playwright and a Chromium executable in CHROMIUM. The test checks the welcome illustration against the synthetic missed-Friday case, the preview label, access by keyboard, source link structure, localised searches, an empty result, unchanged calculation and storage state, and absence of browser requests while filtering. Link structure checks do not verify every external document or independently validate any medical parameter.

The welcome illustration shows a synthetic course of 35 × 2 Gy starting 5 January 2026 on weekdays without holidays, missing 13 February. The final weeks are displayed. Compare an additional weekday on 23 February with recovery on Saturday 14 February ending 20 February. This illustration does not edit the active case.

## Clarity desktop comparison

Open **Examples → Calendar · Missed Friday** and choose **EQD2 change by tissue**. The first chart compares continuing without compensation and the selected option. **Compare A / B** compares two options without changing the selection. Only a separate selection action changes the plan under review. Excluded options retain their reasons and have no selection button.

Each row represents one target or OAR in planner order. In both views the signed value in Gy is the modelled EQD2 of the full course minus the EQD2 of the original course for that same tissue. The zero line represents that tissue's original plan. It is neither a constraint nor a clinical threshold. The scale is symmetric and shared within a chart. It can change when options change. Markers use separate lanes, shapes and numeric columns. The absolute-value table gives the original and both comparison values. Values use two decimals with extra precision for small nonzero deltas. Magnitudes below 1e-9 Gy are displayed as zero to suppress floating-point noise.

[The renderer](../web/effects.js) reads the [existing engine](../web/engine.js) results, including the configured model, tissue ratios, time term where active, delivered fractions, remaining fractions and any fixed components. A dose ratio is a modelling assumption. The chart provides no spatial dose information, complication probability or clinical approval. It does not change option ranking. The adjacent date table covers remaining EBRT fractions only, at displayed dose precision. It cannot establish biological equivalence.

The synthetic example starts on 5 January 2026 with 35 fractions of 2 Gy and misses 13 February. With its supplied settings, the uncompensated course ends on 23 February instead of 20 February. The expected target change for these inputs is −3 × 0.9 / (1 + 2/10) = −2.25 Gy EQD2. This arithmetic check is specific to the example. It does not calibrate parameters for another case.

The separate [experimental calendar search](../validation/calendar_review/search.js) uses direct enumeration for up to 14 calendar days. With 15–42 days and up to six extra slots it keeps available weekdays and shows one example per BID count and maximum rolling seven-day fraction count. It requires the last planned day to be available. The six-day suffix, delivered history, day of week, number of extra fractions, BID count and running peak are sufficient for this restricted search. The representative is deterministic and has no clinical priority. A group can contain different spacing of BID days. Grouped search stops above 250,000 visited states and returns no partial list. It does not change the suggestion, selection or exports. A search exceeding 4,096 final checks returns no partial list. Outside its scope, open the explanation in the results column. Do not infer infeasibility from the absence of a match.

The PDF retains the model suggestion alongside the selected schedule. The treatment sheet follows the selection. Input JSON records inputs, not an approved schedule. If the selected key becomes unavailable and a replacement is displayed, confirm a feasible selection before exporting. A change to inputs may also change dates or doses under the same key. Review them again after editing.

### Interruption calendar

The default desktop action is **Missed fraction**. Click a scheduled day to mark it. Click it again or remove the date below the grid to undo. RTGap asks for confirmation before replacing an extra fraction or dose deviation. An off-plan date needs confirmation and is labelled separately. The missed count uses interruptions on planned days. Explicitly recorded deliveries remain protected.

The action menu changes what a click records. For example, **Linac unavailable for catch-up** excludes a date from catch-up. To record a missed session, return to **Missed fraction**. A reason by itself does not change any dates.

The reason is optional and applies to the whole case. Machine and acute toxicity are visible because they affect the trace or the decision logic. **Other reason** retains the closure, other patient and miscellaneous codes. Removing the last missed date keeps an existing reason visible until cleared. Check the reason when editing a case with multiple interruptions.

**Earliest restart** shows the boundary used by the planner. With automatic timing it is the day after the last recorded miss, extra fraction or dose error when any of those events exist. It can fall on a weekend. Check the selected schedule for the actual first proposed fraction. Expand to set a manual date or compare restart scenarios. Marking a missed session on or after the manual restart restores automatic timing and displays a notice.

See [calendar and input handlers](../web/app.js), [planner, warnings and decision trace](../web/engine.js) and [report](../web/pdf.js).

### Reproduce the release checks

Run the Python and Node commands in the README, then build with `python web/build.py`. With Playwright, Chromium and PyMuPDF installed, set `CHROMIUM` to the browser executable if needed. Run from the project root.

```sh
python validation/desktop_entry.py
python validation/desktop_summary.py
python -m validation.selection_test
python -m validation.calendar_entry
python validation/review_20261215/desktop.py
```

For a regression comparison, set `RTG_BASE` to an earlier built index.html when running the calendar test. It compares all bundled examples in English and Greek, including input, dates, decisions, selected option and restart scenarios.

These tests check software behaviour using synthetic data. Port agreement does not independently validate the model.

## How a case is decided

1. **Site library** (`rtgap sites`). 26 entries cover RCR categories 1–3,
   the 5th-edition draft changes (bladder, glioblastoma, ependymoma),
   combined brachytherapy + EBRT, the 56-day cap for squamous cervix, SABR
   (no acceleration), palliative, and a generic entry. Each entry gives the
   prolongation allowance (ideal / maximum), the tumour parameters and
   default OARs.
2. **Candidate methods** include no compensation, weekend slots, BID,
   combinations of weekend and BID, fewer and larger fractions with the
   original end date, prolongation with raised d and extra fractions.
   Dose-solved methods come in *match tumour* and *match late* variants.
3. **Rules exclude options, and the reason is always shown.**
   - RCR: BID with d > 2.2 Gy; BID on a chemotherapy day (5th-edition draft).
   - Site: overall-time cap; no acceleration.
   - OAR hard limits.
   - Local protocol: no Saturday, Sunday or BID; no dose change or extra
     fractions; maximum d; maximum fractions per week.
4. **Decision** in the RCR order of consideration:
   - prolongation ≤ ideal → nothing to do;
   - otherwise the first same-d weekend or BID option within the ideal;
   - otherwise prolongation ≤ maximum → accept it;
   - otherwise the first same-d option within the maximum;
   - otherwise the first dose-modified option within the tolerances
     (`max_tumour_deficit_pct`, `max_late_increase_pct`; not set by default,
     so a change of fraction size is a clinical decision);
   - otherwise **clinical decision**: the report lists the trade-off
     candidates (best match-tumour, best match-late, extra fractions).

The defaults allow everything. A **protocol file** describes what the
department can actually do and which trade-offs it accepts automatically,
and it can override or add sites (see `examples/protocol_example.yaml`).

## Ideas adopted from related tools (v0.6)

* **Trade-off map** (web app): every option as a point, tumour change against
  late-tissue change, with the tolerance region shaded. After the
  two-dimensional search of Putora et al. (2012).
* **Recoverable share**: how much of the uncompensated tumour loss the best
  feasible option recovers, without raising any late dose and with up to +5 %.
* **Local control, rule of thumb**: the tumour shortfall in days of
  repopulation times the RCR figure of 1.0–1.4 % per day. It is shown only
  when the tumour has a time factor and is not a TCP model.
* **Entered schedule**: type the schedule that was given (or your own) and it
  is evaluated beside the calculated options. It is saved in the input JSON as
  `custom_options`. In 1.19 entered options are eligible for manual review only. The recommendation, automatic candidates and recovery estimates use generated schedules.
* **Retrospective validation**: `rtgap validate validation/cases --csv out.csv`
  compares past cases with the schedule that was given (see
  `validation/README.md`).
* **Benchmark for independent software**: `rtgap benchmark` writes reference
  BED/EQD2 values. Nine plain LQ schedules agree exactly with RadComp
  (`validation/benchmark.md`); LQL-Equiv-web v3.0.0 agrees on tumour BED for five time-corrected schedules and on BED and EQD2 for six large-fraction schedules. Definitions and reproducible inputs are in the same benchmark.

## Review round 2 (v0.5)

* **Incomplete repair is calculated, not only flagged.** Late-responding organs
  get a default repair half-time of 4.4 h from the CHART subcutaneous fibrosis endpoint (Bentzen, Saunders & Dische 1999). Applying this value to other endpoints is an assumption,
  so two fractions on one day raise their EQD2. Set `repair_half_time_h: null`
  for complete repair.
* **Brachytherapy.** `brachy: {fractions: [{date, dose}]}` adds fixed HDR
  fractions: full dose to the primary level, `brachy_ratio` per organ, no
  external beam on those days, and they count in the overall time (the 56-day
  rule for cervix).
* **Uncertainty beside the decision.** The suggestion shows the range of
  outcomes over the parameter grid and is labelled robust or
  parameter-sensitive.
* **Check by hand.** Every schedule comes with its BED sum written out for the
  tumour and the reference organ, in the page and in the PDF, so a second
  physicist can verify it with a calculator.
* **Built-in self-test.** The web app re-runs 15 published values (Basic
  Clinical Radiobiology ch. 9, RCR 2019 Appendix B) at start-up and shows the
  result.
* Per-phase organ dose ratios in the web app (`0.9/0.1`), and a note where the
  generic RCR repopulation values are used outside head and neck.
* `docs/INTENDED_USE.md`: intended use, limitations and a commissioning
  checklist for a department.

## Clinical safeguards (v0.4)

* **Acute reactions.** Every option reports the peak 7-day dose (largest EQD2
  in any 7 consecutive days) against the plan. Weekend, BID and larger
  fractions raise it, and a note appears above +10 %. A department limit
  (`max_weekly_increase_pct`) can exclude options. This is the tool's own
  indicator, not an RCR quantity.
* **Cause of the interruption** (`gap.cause`). The `toxicity` flag affects
  option warnings and the interruption decision path. In the missed-Friday
  example the result changes to `clinical_decision`. The engine evaluates
  dose errors separately before the ordinary interruption decision.
  With `machine`, the trace includes a transfer reminder. See
  [interruption calendar](#interruption-calendar).
* **No automatic change of fraction size by default.** The tolerances
  `max_tumour_deficit_pct` and `max_late_increase_pct` are unset by default,
  so dose-modified schedules are listed for a clinical decision. Same-dose
  weekend and BID options are still suggested on the RCR prolongation rule.
* **Optional time factors for category 2.** Breast (about 0.6 Gy/day, START
  analysis 2016) and prostate (0.31 Gy/day, Vogelius & Bentzen 2013) are
  offered as `published_time_factors` in the site library and are off by default.
  Without a time factor the trace states that the loss from prolongation is
  not quantified.
* The decision is labelled "suggested for discussion".

## Web application (v0.3)

`dist/index.html` is the whole application in one file. Open it in any
browser: it needs no installation and no network, so it also runs offline
on a department PC. It is rebuilt with `python web/build.py`.

* Greek and English interface and report.
* Site library, prescription with dose levels and phases, a calendar where
  you tap the missed days, radiobiological parameters, organs at risk and
  the department's constraints. Every method is always calculated and the
  constraints only exclude options, with the reason shown.
* Each decision step, rule and parameter carries a numbered reference.
* A chart of the cumulative time-corrected tumour EQD2: as prescribed,
  without compensation, and with the selected schedule.
* Robustness analysis and "if treatment resumes on…" scenarios.
* PDF report (Greek or English) with the complete input attached to the PDF
  as `rtgap-input.json` and sign-off lines. The input checksum covers the case
  and engine version. The optional web `report` object records the schedule key,
  role, suggested key, input checksum and report ID. The ID hashes the input
  checksum, course fingerprint and role. Its first 16 hex characters appear
  on the PDF, treatment sheet and filenames. This identifies a calculation,
  not a signed document or a patient. Use a pseudonym because the case
  reference appears in the files and filenames.
* On JSON import the web app recalculates the course. A matching explicit
  selection can be restored. A mismatched report with an available course
  requires review before PDF export. Legacy inputs remain supported.
  The Python planner reads the case independently of web selection metadata.
* Automatic-selection warnings compare unrounded tumour deficit and individual
  late EQD2 increases to the configured percentages, using the decision code's
  tolerance of 1e-9 percentage points. The tumour percentage is informational
  in unchanged-dose weekend and BID steps. They still check the late tolerance.
  Both percentages are used in the automatic dose-change step. These percentages
  are separate from hard constraints. They do not veto manual review.
  See `web/engine.js` (decide), `web/i18n.js` (criteria) and `web/app.js`
  (compute, importReport).
* Calculators for dose-per-fraction errors (Joiner) and BED/EQD2.

The JavaScript engine (`web/engine.js`) is a port of this package. It is
cross-validated against the Python implementation:

```bash
python web/xval/gen_ref.py   # 268 cases with the Python reference
node web/xval/xval.js        # compare the JS engine: 1806 schedules, 0 mismatches
```

## Also in v0.2

* **Dose levels and phases.** Use SIB (one phase, several levels) or sequential
  boosts (several phases). The plan is scaled as a whole, the primary level
  drives the decision, and every level is reported. Each level's repopulation
  uses its *own* overall time: a level finished in phase 1 is not penalised
  for a gap in the boost.
* **Robustness.** The case is re-run over 81 combinations of tumour α/β,
  repopulation rate, kick-off time and late α/β. The report shows the range
  of outcomes for the chosen schedule and how often the decision would
  change.
* **Unknown resume date.** `scenarios: {outage_start, days}`, or
  `--outage-start DATE --days N`, re-runs the decision for every possible
  resume day.
* **Greek public holidays.** `holidays: GR` in the prescription covers
  Orthodox Easter, Clean Monday, Holy Spirit Monday and the fixed dates.
* **Input checks.** Errors stop the calculation (missed date before the
  start, resume date before the gap, …). Warnings appear in the report
  (weekend marked as missed, unknown keys, unusual α/β, …).
* **Saveable record.** The HTML report embeds the complete input, its SHA-256,
  the software version and the time, plus sign-off lines (calculated,
  checked, approved). It prints cleanly to PDF. `rtgap extract report.html`
  recovers the input, and re-running it reproduces the result. `--json`
  writes machine-readable results.
* A reminder to re-plan or rescale in the TPS whenever d changes.

## Install

```bash
pip install -e ".[test]"          # only runtime dependency: PyYAML
```

## Usage

```bash
rtgap sites                                             # site library
rtgap plan examples/hn_machine_breakdown.yaml --html report.html
rtgap plan examples/hn_machine_breakdown.yaml --protocol examples/protocol_example.yaml --html report.html
rtgap plan examples/hn_sib_outage.yaml --html sib.html --json sib.json     # SIB + unknown resume date
rtgap plan examples/hn_sequential_boost.yaml --html seq.html
rtgap extract sib.html -o sib_input.json && rtgap plan sib_input.json      # reproduce a saved report
rtgap error --planned 70 --p 2 --error 8 --e 4          # Joiner eq. 9.3–9.4
rtgap eqd2 -n 33 -d 2 --ab 10 -T 38 --dprolif 0.7 --tk 21
```

Python API:

```python
import datetime as dt
from rtgap import GapPlanner, Prescription, Tissue, Constraints, decide, load_library

rx = Prescription(dt.date(2026, 10, 5), 35, 2.0, closed_dates={dt.date(2026, 10, 28)})
tumour = Tissue.tumour("HNSCC", 10, k_bed=0.9, kickoff_days=28)       # RCR generic values
oars = [Tissue("Late", 3), Tissue("Cord", 2, dose_ratio=0.65, max_eqd2=50)]
p = GapPlanner(rx, tumour, oars, missed_dates=[dt.date(2026, 11, 4), dt.date(2026, 11, 5)],
               constraints=Constraints(allow_saturday=True, allow_bid=True), category=1)
dec = decide(p)
print(dec.status, dec.headline)
for o in dec.feasible:
    print(o.title, o.dose_per_fraction, o.end_date, round(o.tumour.delta, 2))

site = load_library()["cervix_scc"]          # or build tissues/rules from the library
p2 = GapPlanner(rx, site.tumour_tissue(), site.oar_tissues(), missed_dates=[...], rules=site.rules())
```

Custom patterns (explicit dates and BID days) can be added in the case file.

## Model

* BED = Σ d (1 + d/(α/β)) per tissue, with d = dose ratio × prescribed fraction dose.
* Optional incomplete repair between same-day fractions (mono-exponential,
  Thames; for two equal fractions h₂ = θ = exp(−ln2·Δt/T½)). Overnight repair
  is assumed complete.
* Tumour: EQD2_T = EQD2 − D_prolif · (T − T_k) for T > T_k, where
  T = last − first fraction date (RCR convention: 35 fx Mon→Fri = 46 d).
  D_prolif (EQD2/day, *Basic Clinical Radiobiology*) and K (BED/day, RCR)
  are related by K = D_prolif × BED(1 × 2 Gy)/2. The reference fraction uses the same model as the course, including the linear branch when d_T < 2 Gy. RTGap divides net BED by this reference factor to express time-corrected EQD2. The change relative to the prescription is the primary comparison.
* Under plain LQ the tumour EQD2 is exactly quadratic in the new dose per fraction, so
  solutions are closed-form (positive root). Doses are rounded (default
  0.01 Gy) **before** evaluation. The unrounded value is shown in the report.
* Dose errors (Joiner 2004): D = P − E, d = (Pp − Ee)/(P − E). These restore
  every tissue at once, independent of α/β. They are valid only without
  incomplete repair and with an unchanged overall time.

## Validation

`pytest` reproduces published worked examples:

| Source | Case | Reproduced |
|--------|------|-----------|
| BCR ch. 9, Ex. 4 | 66 Gy/38 d ≡ 70.9 Gy/45 d (D_prolif 0.7) | ✓ |
| BCR ch. 9, Ex. 5 | 5×5 Gy, Wed missed → 2 × 6.7 Gy; bowel EQD2 37.5 → 38.9 Gy; fibrosis 45 → 48.5 Gy | ✓ |
| BCR ch. 9, Ex. 6 | 35×2 Gy, 2×4 Gy error → d = 1.74 Gy, 36 × 1.72 Gy | ✓ |
| RCR 2019 App. B | reference 70/35/46 d: BED₁₀ 67.8, BED₃ 116.7 | ✓ |
| RCR 2019 App. B, Ex. 3 | week 7 lost: weekend to day 51 → d = 2.62 Gy, BED₃ +6.7 %, 74.7 Gy EQD2; 2.3 Gy compromise −3.5 % / +3.1 % | ✓ |
| RCR 2019 App. B, Ex. 4 | weeks 6–7 lost: 3.22 Gy (−13.2 %), 2.57 Gy (BED 60.1), 1.87 Gy BID (61.9), 2.85 Gy to day 60 (BED₃ 138.9) | ✓ |

BCR = Joiner & van der Kogel (eds.), *Basic Clinical Radiobiology* (Bentzen & Joiner, ch. 9).

## Default parameters

The examples use the generic RCR (2019) values: tumour α/β = 10 Gy,
K = 0.9 Gy₁₀/day (≈ 0.75 Gy EQD2/day) after T_k = 28 days, late α/β = 3 Gy,
cord α/β = 2 Gy. These are generic values and not patient-specific
recommendations. The RCR 5th edition is in consultation, so the defaults
should be revisited when it is published.

## Roadmap

* DVH-based OAR evaluation from DICOM RT Dose (cf. O'Shea et al., JACMP 2022)
* Incomplete repair across consecutive BID days
* Direct selection of first or second fraction when adding a dose correction on the web calendar. Imported second-slot corrections are preserved.
* Update the library when the RCR 5th edition is final
* Retrospective validation on real cases and an independent second check

## References

* Bentzen SM, Joiner MC. The linear-quadratic approach in clinical practice. In: Joiner MC, van der Kogel AJ (eds.), *Basic Clinical Radiobiology*.
* The Royal College of Radiologists. *The timely delivery of radical radiotherapy: guidelines for the management of unscheduled treatment interruptions*, 4th ed. London: RCR, 2019.
* Haviland JS et al. The UK START trials: 10-year follow-up. *Lancet Oncol* 2013;14:1086–1094 (breast α/β 3.5 Gy).
* Vogelius IR, Bentzen SM. Diminishing returns from ultrahypofractionated radiation therapy for prostate cancer. *IJROBP* 2020;107:299–304 (α/β 1.6 Gy).
* The Royal College of Radiologists. *Management of unscheduled radiotherapy treatment interruptions*, 5th ed., draft for consultation.
* Joiner MC. A simple α/β-independent method to derive fully isoeffective schedules following changes in dose per fraction. *Int J Radiat Oncol Biol Phys* 2004;58:871–875.
* Thames HD. An "incomplete-repair" model for survival after fractionated and continuous irradiations. *Int J Radiat Biol* 1985;47:319–339.

## Licence

GNU AGPL-3.0-or-later; commercial licences on request. Copyright (C) 2026 Konstantinos Vasilopoulos.
