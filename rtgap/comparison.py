"""Blind, fraction-level comparison of one recorded post-interruption schedule."""
from __future__ import annotations

import math

from .analysis import local_control_loss
from .config import planner_from_dict
from .decide import decide


def _signature(option):
    # Fraction ordering/equality alone ignores dose and phase.
    return sorted((f.date, f.slot, f.phase, f.dose) for f in option.new_fractions)


def compare_case(data: dict, protocol: dict | None = None) -> dict:
    """Use only model inputs in the first decision. Never infer a recorded dose."""
    wrapped = "case" in data and "prescription" not in data
    cfg = dict(data["case"] if wrapped else data)
    embedded = data.get("protocol") if wrapped else cfg.pop("protocol", None)
    if embedded and protocol is not None and embedded != protocol:
        raise ValueError("Conflicting protocols. Supply only one department protocol.")
    rules = protocol if protocol is not None else embedded
    if rules is not None and not isinstance(rules, dict):
        raise ValueError("Supply the department protocol as an object or with --protocol")
    records = cfg.pop("custom_options", [])
    p, _ = planner_from_dict(cfg, rules)
    decision = decide(p)
    sug = decision.recommended
    row = dict(site=p.rules.site_id or "", status=decision.status,
               tool_schedule=f"{sug.n_new} x {sug.dose_per_fraction:.2f} Gy ({sug.title})" if sug else "",
               tool_end=sug.end_date.isoformat() if sug else "",
               tool_d_tumour=round(sug.tumour.delta, 2) if sug else "",
               tool_d_late_pct=round(sug.max_late_increase_pct, 1) if sug else "",
               same_as_tool="not_evaluable", comparison_reason="")

    def skip(reason):
        return dict(row, comparison_reason=reason)

    if records is None or records == []:
        return skip("no_record")
    if not isinstance(records, list) or not isinstance(records[0], dict):
        return skip("invalid_record")
    if len(records) != 1:
        return skip("multiple_records")
    if not p.remaining:
        return skip("completed_course")
    if p.rx.is_multilevel or p.fixed:
        return skip("needs_phase_or_brachy_record")
    record = records[0]
    if set(record) - {"name", "strategy", "dose", "dates", "bid_dates"}:
        return skip("unsupported_record")
    if record.get("strategy") != "dose":
        return skip("dose_not_observed")
    dose = record.get("dose")
    if type(dose) not in (int, float) or not math.isfinite(dose) or dose <= 0:
        return skip("invalid_dose")
    if not isinstance(record.get("dates"), list) or not isinstance(record.get("bid_dates", []), list):
        return skip("invalid_record")
    try:
        # Keep the second planner and its warnings distinct from the first decision.
        q, (given,) = planner_from_dict(dict(cfg, custom_options=records), rules)
        decide(q, q.options() + [given])
        loss = local_control_loss(q, given)
    except (ValueError, TypeError, AttributeError, ArithmeticError, KeyError):
        return skip("invalid_record")
    row.update(given_schedule=f"{given.n_new} x {given.dose_per_fraction:.2f} Gy",
               given_end=given.end_date.isoformat(), given_ext_days=given.extension_days,
               given_d_tumour=round(given.tumour.delta, 2),
               given_d_late_pct=round(given.max_late_increase_pct, 1),
               given_peak7_pct=round(given.weekly_increase_pct),
               given_lc_loss_pct=f"{loss[0]:.1f}-{loss[1]:.1f}" if loss else "",
               given_rule_violations="; ".join(given.rejected))
    if sug is None:
        return skip("no_automatic_schedule")
    a, b = _signature(sug), _signature(given)
    calendar = [x[:3] for x in a] == [x[:3] for x in b]
    doses = len(a) == len(b) and all(math.isclose(x[3], y[3], rel_tol=0, abs_tol=1e-8)
                                      for x, y in zip(a, b))
    row.update(calendar_equal=calendar, dose_equal=doses,
               same_as_tool="yes" if calendar and doses else "no",
               comparison_reason="calendar_or_phase" if not calendar else "" if doses else "dose")
    return row
