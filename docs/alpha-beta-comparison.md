# Orbit 1.15.0 · Comparing tumour α/β estimates

[Open comparison](https://konsvasilopoulos.github.io/RTGap/index.html?lang=en#compare) or choose **Compare α/β** under **Parameters and sources**. The first row is the library reference, even if a different value is active in the planner. The exercise uses seven fixed examples. It neither reads nor applies the case prescription. Changing the site resets the example.

## What changes

Only α/β varies across rows. The example uses the linear-quadratic model, equal fractions, full repair and no time correction. With D in Gy, n fractions and a = α/β in Gy, EQD2 = D × (D/n + a)/(2 + a). Subtract the first row before rounding. The spread is max minus min across the three point estimates. Intervals describe uncertainty in α/β, not EQD2. No pooling, dose recommendation, interruption compensation or change to the planner is implied.

## Source selection

Illustrative selection of trial and pooled estimates, not a systematic review. Compare within each site, with attention to the endpoint and possible patient overlap. All numbers below are in Gy. Independent review is pending.

| Source and locator | α/β | 95% CI | Interpretation |
|---|---:|---|---|
| [Haviland 2013](https://pubmed.ncbi.nlm.nih.gov/24055415/), pooled START pilot and START-A, Results | 3.5 | 1.2–5.7 | Locoregional relapse. Includes pilot data also represented below. |
| [Owen 2006](https://pubmed.ncbi.nlm.nih.gov/16750496/), Findings | 4.0 | 1.0–7.8 | Pilot trial, ipsilateral tumour relapse, secondary endpoint. |
| [Brunt 2020](https://pmc.ncbi.nlm.nih.gov/articles/PMC7262592/), FAST-Forward Results | 3.7 | 0.4–6.9 | Adjusted five-year ipsilateral relapse analysis. The unadjusted estimate has the same displayed point but a different interval. |
| [Vogelius & Bentzen 2020](https://doi.org/10.1016/j.ijrobp.2020.01.010), Results | 1.6 | 1.3–2.0 | Biochemical control in 14 trials with substantial heterogeneity. |
| [Miralbell 2012](https://pubmed.ncbi.nlm.nih.gov/21324610/), Results and Fig. 1 | 1.4 | 0.9–2.2 | Seven institutional datasets, five-year biochemical outcome. |
| [Dearnaley 2016](https://pmc.ncbi.nlm.nih.gov/articles/PMC4961874/), CHHiP Discussion | 1.8 | Not entered | Biochemical or clinical failure. Estimate without time correction. No interval inferred from other studies. |

## Reproduction checks

Run python web/build.py and CHROMIUM=/path/to/chrome python validation/orbit_desktop.py with Playwright. The test checks source row order, EQD2, differences, spread, state preservation and no requests during use. It independently computes 21 outputs across seven examples. For α/β = 3.7, the FAST-Forward Results give 44.7, 43.1 and 40.6 Gy EQD2 at 40/15, 27/5 and 26/5 respectively. Their unadjusted point estimate is used for this precision check. At 50/25 and 74/37 the spread must be zero. Agreement tests arithmetic, not clinical validity, study eligibility or the original estimation methods.

Before extending to other sites, review source overlap, interval definitions, endpoints and time correction independently. Keep any future literature discovery assistant separate from the case and from acceptance of numerical inputs.
