"""Synthetic regressions for independent retrospective validation."""
import copy
import json
from pathlib import Path

import pytest

from rtgap.comparison import compare_case
from rtgap.config import planner_from_dict
from rtgap.decide import decide
from rtgap.analysis import recoverable_fraction, sensitivity

ROOT = Path(__file__).resolve().parents[1] / "validation/orbit119/fixtures"


def load(name="exact"):
    return json.loads((ROOT / (name + ".json")).read_text())


@pytest.mark.parametrize("name,match,reason", [
    ("exact", "yes", ""),
    ("second_sat", "no", "calendar_or_phase"),
    ("bid_instead", "no", "calendar_or_phase"),
    ("forbidden_sunday", "no", "calendar_or_phase"),
    ("dose_plus_001", "no", "dose"),
    ("dose_plus_002", "no", "dose"),
    ("custom", "not_evaluable", "no_automatic_schedule"),
    ("percentage_41", "not_evaluable", "no_record"),
])
def test_record_outcomes(name, match, reason):
    cfg = load(name)
    prior = copy.deepcopy(cfg)
    row = compare_case(cfg)
    assert cfg == prior
    assert row["same_as_tool"] == match and row["comparison_reason"] == reason
    if name == "forbidden_sunday":
        assert "Sunday" in row["given_rule_violations"]


@pytest.mark.parametrize("attr,value,expected", [
    ("dose", None, "invalid_dose"), ("dose", True, "invalid_dose"),
    ("dose", float("nan"), "invalid_dose"), ("dose", 0, "invalid_dose"),
    ("dates", [], "invalid_record"), ("strategy", "match_tumour", "dose_not_observed"),
    ("bid_dates", ["2026-02-01"], "invalid_record"), ("phases", [], "unsupported_record"),
])
def test_abstain_without_losing_prediction(attr, value, expected):
    cfg = load()
    cfg["custom_options"][0][attr] = value
    row = compare_case(cfg)
    assert row["tool_schedule"] == compare_case(load())["tool_schedule"]
    assert row["comparison_reason"] == expected and row["same_as_tool"] == "not_evaluable"


def test_protocol_and_multiple_records():
    cfg = load()
    result = compare_case({"case": cfg, "protocol": {"constraints": {"allow_saturday": False}}})
    assert "Saturday" in result["given_rule_violations"]
    cfg["custom_options"] *= 2
    assert compare_case(cfg)["comparison_reason"] == "multiple_records"


def test_no_self_recommendation_or_stability_bias():
    p, extra = planner_from_dict(load("custom"))
    initial = decide(p)
    after = decide(p, p.options() + extra)
    assert after.status == initial.status == "clinical_decision"
    assert after.recommended is None and extra[0] in after.feasible
    assert [o.key for o in after.candidates] == [o.key for o in initial.candidates]
    assert not extra[0].recommended
    assert recoverable_fraction(p, initial, 5) == recoverable_fraction(p, after, 5)
    assert sensitivity(p, after).same_fraction == pytest.approx(45 / 81)
