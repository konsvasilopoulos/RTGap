"""Regression probes for R04, R05, R06 and R12 using synthetic records only."""
from datetime import date

import pytest

from rtgap.config import planner_from_dict
from rtgap.decide import decide
from rtgap.report import html_report, text_report
from rtgap.schedule import parse_date
from rtgap.validation import ValidationError

RX = dict(start="2026-01-05", n_fractions=35, dose_per_fraction=2)
GAP = dict(missed_dates=["2026-02-18"])
K = "k_bed_per_day"
DP = "dprolif_eqd2_per_day"


def plan(protocol=None, **changes):
    case = dict(site="hn_scc", prescription=RX, gap=GAP)
    return planner_from_dict({**case, **changes}, protocol)


@pytest.mark.parametrize("changes,first,count,why", [
    (dict(gap=dict(GAP, unavailable_dates=["2026-02-19"])), 19, 3, "unavailable"),
    (dict(prescription=dict(RX, closed_dates=["2026-02-19"])), 19, 3, "unavailable"),
    (dict(brachy=dict(fractions=[dict(date="2026-02-19", dose=5)])), 19, 3, "brachytherapy"),
    ({}, 17, 3, "delivered"),
    ({}, 18, 3, "resume"),
    (dict(constraints=dict(allow_extra_fractions=False)), 19, 4, "extra fractions"),
    (dict(constraints=dict(max_extra_fractions=1)), 19, 5, "extra fractions"),
    (dict(constraints=dict(allow_extra_fractions=False)), 19, 3, None),
    (dict(constraints=dict(max_extra_fractions=1)), 19, 4, None),
])
def test_final_calendar(changes, first, count, why):
    co = dict(dates=[f"2026-02-{d}" for d in range(first, first + count)], strategy="dose", dose=2)
    p, extra = plan(custom_options=[co], **changes)
    dec = decide(p, p.options() + extra)
    o, = extra
    if why:
        assert o in dec.rejected and o not in dec.candidates and dec.recommended is not o
        assert any(why in r.lower() for r in o.rejected)
    else:
        assert o in dec.feasible


@pytest.mark.parametrize("rate", [{K: 0.9, DP: 0.75}, {K: 0.0, DP: 0.0}, {K: 0.9, DP: 0.4}])
def test_ambiguous_time_input(rate):
    with pytest.raises(ValidationError, match="dprolif_eqd2_per_day"):
        plan(tumour=rate)
    with pytest.raises(ValidationError, match="dprolif_eqd2_per_day"):
        plan(dict(sites=dict(hn_scc=dict(tumour=rate))))


@pytest.mark.parametrize("rate,expected", [({K: .9}, 56.5), ({DP: .75}, 56.5),
                                           ({K: 0}, 70), ({DP: 0}, 70), ({K: .9, "kickoff_days": None}, 70)])
def test_time_overrides(rate, expected):
    p, _ = plan(tumour=rate)
    assert p.planned_tumour == pytest.approx(expected)
    if "kickoff_days" in rate:
        assert p.input_warnings


def test_protocol_rate_replaces_site_and_case_replaces_protocol():
    protocol = dict(sites=dict(hn_scc=dict(tumour={DP: .5})))
    assert plan(protocol)[0].planned_tumour == pytest.approx(61)
    assert plan(protocol, tumour={K: .9})[0].planned_tumour == pytest.approx(56.5)


@pytest.mark.parametrize("actual,expected", [(4, 8/3), (1, -13/12), (2, 0)])
def test_completed_dose_error(actual, expected):
    p, _ = plan(gap=dict(dose_errors=[dict(date="2026-02-20", dose=actual)]))
    dec = decide(p)
    assert p.remaining == 0
    assert dec.status == ("completed_deviation" if expected else "no_gap")
    assert not dec.recommended and not dec.candidates and not dec.feasible
    assert p.error_effect(p.tumour) == pytest.approx(expected)
    if expected:
        for report in [text_report(p, dec), html_report(p, dec)]:
            assert f"{expected:+.2f}" in report and "review" in report.lower()
            assert "nothing to compensate" not in report.lower() and "nothing to do" not in report.lower()
            assert "resume " not in report.lower()


@pytest.mark.parametrize("bad", ["2026-02-30", "2025-02-29", "2026-04-31", "2026-13-01",
                                 "2026-02-10extra", "2026-02-10T12:00", "20260210", 20260210])
def test_strict_dates(bad):
    with pytest.raises(ValueError):
        parse_date(bad)
    with pytest.raises(ValidationError):
        plan(gap=dict(missed_dates=[bad]))


def test_leap_year_and_year_boundary():
    for value in ("2024-02-29", "2026-12-31", "2027-01-01"):
        assert parse_date(value).isoformat() == value
    assert parse_date(date(2024, 2, 29)) == date(2024, 2, 29)


def test_date_paths():
    bad = "2026-02-30"
    for kw in [dict(prescription=dict(RX, start=bad)), dict(prescription=dict(RX, closed_dates=[bad])),
               dict(gap=dict(resume_date=bad)), dict(gap=dict(unavailable_dates=[bad])),
               dict(constraints=dict(chemo_dates=[bad])), dict(brachy=dict(fractions=[dict(date=bad, dose=5)])),
               dict(custom_options=[dict(dates=[bad])]), dict(scenarios=dict(outage_start=bad)),
               dict(scenarios=dict(resume_dates=[bad]))]:
        with pytest.raises(ValidationError):
            plan(**kw)


@pytest.mark.parametrize("rate", [None, "", -1, True, float("inf")])
def test_bad_rate_is_not_inherited_or_interpreted_as_zero(rate):
    with pytest.raises(ValidationError):
        plan(tumour={DP: rate})


def test_cli_date_diagnostics_and_completed_export(tmp_path, capsys):
    import json
    from rtgap.cli import main

    path = tmp_path / "synthetic.yaml"
    result = tmp_path / "out.json"
    path.write_text("site: hn_scc\nprescription: {start: 2026-02-30, n_fractions: 35, dose_per_fraction: 2}\n")
    args = ["plan", str(path), "--json", str(result)]
    assert main(args) == 2 and not result.exists()
    assert capsys.readouterr().err
    path.write_text(json.dumps(dict(site="hn_scc", prescription=RX,
                                    gap=dict(dose_errors=[dict(date="2026-02-20", dose=4)]))))
    assert main(args + ["--outage-start", "2026-02-30"]) == 2 and not result.exists()
    assert main(args + ["--outage-start", "2026-02-12"]) == 0
    data = json.loads(result.read_text())
    assert data["summary"]["resume"] is None
    assert data["decision"]["status"] == "completed_deviation"
    assert data["decision"]["recommended"] is None
    assert data["decision"]["dose_deviations"] == [
        dict(date="2026-02-20", slot=0, intended_Gy=2, actual_Gy=4)]
    assert not data.get("scenarios")
