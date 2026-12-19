# Orbit 1.19.0 · Decision checks

Run from the root with Python 3.12, PyYAML and Node 20 or newer. The desktop checks also require Playwright, a Chromium executable and PyMuPDF. All cases here are synthetic.

```bash
python web/build.py
python -m pytest -q
node --test web/xval/*.test.js validation/calendar_review/search.test.js
python validation/orbit119/replay.py
python -m rtgap.cli validate validation/orbit119/fixtures --csv results.csv
python -m validation.orbit119.desktop
```

Set CHROMIUM to the browser executable if necessary. The replay writes a local intermediate engine_output.jsonl. Its reference digest comes from the same collector on 1.18.0, using Node 24.24.0 and LF line endings. A digest mismatch requires review of the individual numeric differences, including any runtime differences. The 16,000 tests use simple weekday courses, a single gap, one level and one synthetic late tissue. Their 138,080 generated options match the previous version, including status, suggested key, schedule, rejection codes and numeric outputs in the collector. Source stability by itself cannot establish clinical validity.

The 24,570 input probes vary a recorded dose around a model-matched value. They require the same recommendation and fallback keys with and without a comparison. The eleven fixtures cover exact and near matches and cases where comparison is unavailable. The synthetic 7 × 2.91 Gy case requires clinical review both before and after the entered course is evaluated. At the reference parameter values, the decision is unchanged. With the default grid, 45 out of 81 combinations return no automatic recommendation. This is a grid frequency, not an outcome probability.

## Calendar reference

reference.json stores the ID in cohort.py and a list of triples containing the BID-day count, percent increase in the seven-day peak, and number of calendars in that cell. The 342 IDs were chosen because the original *automatic* set missed an on-time same-dose option on the 1.18.0 head-and-neck test grid. Every available regular weekday was retained. At most one extra fraction per weekday and one total fraction per allowed weekend day were considered. Selection of the reference cells used non-dominance on BID count and rolling peak alone. The reference was independently checked by direct enumeration of 229,096 placements after preliminary filters and by dynamic programming. No participant records or input histories from clinical practice are included.

For these IDs, 124 were covered by the short-window browser and 184 more by grouped search. All expected cell counts in those 308 scenarios were reproduced. The other 34 retain an input warning with a 5.99 h BID interval. The search stops on warnings, even if a weekend-only solution could exist. The extended interface displays representatives for all feasible groups, including groups outside the reference frontier. Each displayed example is checked by the engine. Membership in a group does not establish clinical equivalence. There is no change to the original automatic generator.

## Next review

Repeat the two-role desktop exercise with a radiation oncologist and medical physicist. In particular ask who authored the recorded option, what the percentage warning means, and whether the grouped calendar is part of the suggestion. Keep the candidate set and the observed course separate in any retrospective study. Actual delivery time, dose distribution, multiple phases and spatial coverage require separate records and review.
