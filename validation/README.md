# Validation

## Retrospective comparison with past decisions
Use one de-identified YAML or JSON case per file. Supply one recorded course in `custom_options` with `strategy: dose`, an observed numerical dose, unique dates and an optional subset of BID dates. See [the synthetic inputs](orbit119/fixtures). Keep all post-decision information outside the case inputs used for planning.

    rtgap validate validation/cases --protocol my_department.yaml --csv validation/results.csv

The first planner receives no recorded schedule. A separate planner evaluates the observation. The recorded schedule cannot be recommended automatically. A conflicting embedded and external protocol yields an input error.

The CSV column `same_as_tool` has three values. A yes requires the same future fractions by date, slot, phase and dose within an absolute tolerance of 1e-8 Gy. A no identifies a difference. The value `not_evaluable` covers missing suggestions or records, invalid or multiple records, model-inferred doses, completed courses, multi-level prescriptions and brachytherapy. Check `comparison_reason`, `calendar_equal`, `dose_equal` and `given_rule_violations` separately. The denominator for exact agreement excludes non-evaluable rows. Report exclusions alongside the result. A web export may contain a hypothetical dose. Only the reviewer can establish that a recorded course was actually delivered. Within-day clock times, DVHs and clinical appropriateness are outside this comparison.

## Comparison with independent software
See [benchmark.md](benchmark.md) for the completed RadComp and LQL-Equiv-web comparisons, inputs, output definitions, and reproduction commands. Use `rtgap benchmark` for a fresh table of RTGap reference values.
