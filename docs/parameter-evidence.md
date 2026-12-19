# Orbit 1.14.0 · Parameter evidence review

17 December 2026 · Research and education · Independent clinical review pending

Open **Parameters and sources**, select a record and expand **Evidence**. The first link in each evidence section is specific to the parameter or pair. Other references below the section may address the profile as a whole. Search stays local. A library value may differ from a case or department override.

There are 50 numerical records with 68 explanations. These include 26 tumour ratios, 18 paired time defaults, 15 tissue records and nine time mappings. A pair is counted once. The existing 27 references remain separate. [Implementation](../web/atlas.js) and [input snapshot](../validation/orbit_evidence.json).

## Interpretation and traceability

| Parameter | Source and locator | Population, endpoint and limitation |
|---|---|---|
| Generic tumour α/β, generic late effect, spinal cord | [RCR 2019](https://www.rcr.ac.uk/media/z5jgmrhd/rcr-publications_the-timely-delivery-of-radical-radiotherapy-guidelines-for-the-management-of-unscheduled-treatment-interruptions-4th-edition_january-2019.pdf#page=26), Equations | BED conventions. A tissue name beside the generic late value does not imply a fit for that tissue. |
| K with Tₖ | Same guideline, PDF p. 18, paragraph immediately before §5.5 | Head and neck working pair. RTGap extrapolates it to 17 other profiles. The nearby interval for a different estimate of K cannot be assigned to this working pair. |
| Breast α/β | [START](https://pubmed.ncbi.nlm.nih.gov/24055415/), full article Results, pooled pilot and START-A analysis | Locoregional relapse, 349 events among 3,646 women. Distinguish tumour control from normal tissue change. |
| Prostate α/β | [Vogelius & Bentzen 2020](https://doi.org/10.1016/j.ijrobp.2020.01.010), abstract Results | Biochemical control in 14 trials with substantial heterogeneity. |
| Palpable induration | [Yarnold](https://pubmed.ncbi.nlm.nih.gov/15878095/), abstract Results | Early breast cancer. Endpoint-specific estimate. |
| Rectal bleeding G1+ and haematuria G1+ | CHHiP [GI](https://pmc.ncbi.nlm.nih.gov/articles/PMC8129972/) and [GU](https://pubmed.ncbi.nlm.nih.gov/35985457/), abstract Results | Prostate trials. GI without dose modification, GU LKB-EQD2. Distinct outcomes and model specifications. |
| D2cm³ OAR α/β and repair half-time | [EMBRACE II](https://www.embracestudy.dk/UserUpload/PublicDocuments/EMBRACE%20II%20Protocol.pdf#page=10), dose summation p. 10 and planning §10.6.2 | Assumptions for combining cervical EBRT and brachytherapy. |
| Late bowel α/β | [Book catalogue](https://search.worldcat.org/title/Basic-clinical-radiobiology/oclc/390491852) | Bentzen and Joiner, 4th edition, chapter 9, printed p. 128, Example 5 citing Table 9.1. Bowel α/β 4 Gy is a worked assumption. 2 × 5 plus 2 × 6.7 Gy yields 38.90 Gy EQD2. Rounding the tumour match to 6.73 instead gives 39.07 Gy EQD2. |

## Seven time sources

An article reporting Gy/day does not automatically establish a BED rate. The app displays daily dose estimates on its EQD2 scale. The original fractionation assumptions and any conversions require independent review. This release adds no conversion and changes no model input.

| Source | Interpretation |
|---|---|
| [Withers](https://medicaljournalssweden.se/actaoncologica/article/download/33350/38276/87679#page=8), p. 138 and discussion | Head and neck tumour control. Approximate lag range, no 95% designation. |
| [Roberts](https://pubmed.ncbi.nlm.nih.gov/8087485/), abstract | Two laryngeal trials. The lag interval includes zero. |
| [Koukourakis](https://pubmed.ncbi.nlm.nih.gov/8567332/), Results | NSCLC, two-year disease-free survival. Day 20 is an analysis threshold. The whole-cohort rate differs from the subgroup estimate. |
| [Maciejewski & Majewski](https://pubmed.ncbi.nlm.nih.gov/1924851/), abstract | Bladder local control. RTGap uses the lower edge of the approximate lag range. Both bladder profiles reference this same study. |
| [Huang](https://pmc.ncbi.nlm.nih.gov/articles/PMC3369115/), Methods and Results | Local control, 80 cervical cancers of mixed histology. Both cervical profiles reference the same onset estimate. It does not supply their K. |
| [START time analysis](https://doi.org/10.1016/j.radonc.2016.08.027), Results | Early breast cancer, adjusted locoregional relapse. Hypothesis-generating. |
| [Vogelius & Bentzen 2013](https://pubmed.ncbi.nlm.nih.gov/22652106/), Results | Separate time analysis of two prostate studies. For this and START time, zero lag encodes a linear term. |

## Change control

Run python web/build.py and python validation/orbit_desktop.py with CHROMIUM set. The test compares inputs against the snapshot, checks evidence counts and links, then exercises searches without allowing state changes. A snapshot difference requires checking the article and both languages before accepting updated data. These tests cannot validate medical applicability, the content of external pages or their availability.

Next review should record reviewer identity, source edition, exact table or equation, original units, endpoint, population, uncertainty and applicability per estimate. Recheck the seven time sources and all extrapolations before considering changes to defaults.


## Orbit 1.19 · Source addendum, 19 December 2026

[Bladder cancer, RCR consensus, 2023, §3.7, p. 21](https://www.rcr.ac.uk/media/00nfoiko/rcr-publications_bladder-cancer-rcr-consensus-statements_may-2023.pdf#page=21) supports category 1 independently of the consultation draft. The historical 2019 profile is retained. The classification supplies no K or Tₖ. This update changes source attribution only.
