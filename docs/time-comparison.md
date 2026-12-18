# Orbit 1.16.0 · Time, repopulation and endpoint specificity

[Open the comparison](https://konsvasilopoulos.github.io/RTGap/index.html?lang=en#time) or choose **Time · K and Tₖ** in Parameters and sources. Research and education only. Independent review is pending.

## What the comparison measures

For a fixed dose and fractionation, only the elapsed duration changes. Day zero is the first fraction. Let T₁ be the original elapsed days and T₂ the extended elapsed days. The positive additional BED loss in Gy for tumour α/β = 10 Gy is

    K × [max(0, T₂ − Tₖ) − max(0, T₁ − Tₖ)]

This is the change in the time term alone. It is not a physical dose to add, a prediction of patient outcome or a comparison of clinical efficacy. Zero means no added penalty under that model, not absence of clinical risk. The examples have no link to the current case. The common day convention and zero floor are RTGap choices for illustration. Rates in EQD2/day are excluded.

| Source | Setting | K in Gy BED/day | Tₖ in days |
|---|---|---:|---:|
| [RCR 2019, PDF p. 18](https://www.rcr.ac.uk/media/z5jgmrhd/rcr-publications_the-timely-delivery-of-radical-radiotherapy-guidelines-for-the-management-of-unscheduled-treatment-interruptions-4th-edition_january-2019.pdf#page=18) | Head and neck working convention | 0.9 | 28 |
| [Moon et al., HYPORT, RT subsection](https://pmc.ncbi.nlm.nih.gov/articles/PMC12228546/) | Postoperative head and neck SCC, phase 1 planning model | ln(2)/(0.35 × 3) | 21 |
| [Kouloulias et al., LQ modeling and NTD](https://pmc.ncbi.nlm.nih.gov/articles/PMC3691085/) | T1–T2 glottic carcinoma, accelerated hypofractionation | 0.693/(0.35 × 5) | 21 |

The last two K values are calculated here from assumed α in inverse Gy and doubling time in days, retaining the numerator used by each article. They are not direct estimates from interruption outcomes. Assumptions stay paired. Do not rank, pool or substitute across these settings. No confidence interval is assigned.

For 25 → 30 days the extra days counted are 2, 5 and 5, yielding 1.80, 3.30 and 1.98 Gy BED respectively. For 18 → 21 all three changes are zero. With no extension the additional loss is zero even if prior loss is nonzero.

## Three additional reference-only outcomes

- [CHHiP rectal analysis, abstract Results](https://pmc.ncbi.nlm.nih.gov/articles/PMC8129972/). Sphincter control G1+, no dose-modifying factor, α/β 3.1 Gy (95% CI 1.4–9.1).
- [CHHiP urinary analysis, abstract Results](https://pubmed.ncbi.nlm.nih.gov/35985457/). LKB-EQD2 estimates for dysuria G1+ and haematuria G2+ are 2.0 Gy (1.2–3.2) and 0.6 Gy (0.1–1.7), respectively, with 95% intervals.

These endpoints come from the same prostate trial. Grade thresholds can overlap. They are neither independent replications nor generic tissue ratios. The existing picker is unchanged. The catalogue now has 26 profiles, 18 OAR or toxicity records, 11 time records and 33 sources. The two derived K records are separate from the nine earlier site-to-study links.

## Verification and discovery

Run python web/build.py and CHROMIUM=/path/to/chrome python validation/orbit_desktop.py. The independent check enumerates calendar days strictly after onset for 66 duration pairs in 1.17.0 (36 in 1.16.0) and three models, checks output rounding, source links, new endpoints, search persistence and unchanged case state. This does not constitute clinical validation.

The Sources filter and empty searches expose four fixed PubMed queries for discovery. Only explicitly opening a link leaves RTGap. Typed searches and case data are never interpolated into those URLs. No AI service, live import or automatic acceptance of values is involved. Review the original study, population, units, endpoint, grade and overlap before adding any future record.
