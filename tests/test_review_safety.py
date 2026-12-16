"""Regression cases for the 15 December review. All data are synthetic."""
from datetime import date

import pytest

from rtgap.analysis import resume_scenarios
from rtgap.config import planner_from_dict
from rtgap.decide import decide

RX = dict(start="2026-01-05", n_fractions=35, dose_per_fraction=2)
WEEK6 = [f"2026-02-{d:02}" for d in range(9, 14)]


def plan(gap=None, **constraints):
    return planner_from_dict(dict(site="hn_scc", prescription=RX,
                                  gap=gap if gap is not None else dict(missed_dates=WEEK6),
                                  constraints=dict(allow_saturday=False, allow_sunday=False, **constraints)))[0]


@pytest.mark.parametrize("hours", [4, 5.99, 6, 6.01])
def test_future_bid_interval(hours):
    p = plan(bid_interval_h=hours)
    d = decide(p)
    if hours < 6:
        assert not any(o.n_bid_days for o in d.feasible)
        assert any(o.n_bid_days and any("6 h" in r for r in o.rejected) for o in d.rejected)
        assert not d.recommended or not d.recommended.n_bid_days
        assert p.input_warnings
    else:
        assert d.recommended and d.recommended.n_bid_days == 5
    assert not any(o.n_bid_days for o in decide(plan(allow_bid=False)).feasible)


@pytest.mark.parametrize("value", [None, "", -1, 0, float("nan"), 24])
def test_invalid_explicit_interval(value):
    with pytest.raises(ValueError):
        plan(bid_interval_h=value)


def test_past_bid_is_counted_even_if_future_bid_forbidden():
    p = plan(dict(extra_delivered=["2026-01-06"], missed_dates=WEEK6),
             allow_bid=False, bid_interval_h=4)
    assert len(p.delivered) == 26 and p.remaining == 9
    assert p.input_warnings and not any(o.n_bid_days for o in decide(p).feasible)


def test_resume_scenario_uses_actual_deliveries():
    gap = dict(missed_dates=["2026-01-08"], resume_date="2026-01-09",
               delivered=[dict(date="2026-01-05", dose=2), dict(date="2026-01-06", dose=2)])
    p = plan(gap)
    row, = resume_scenarios(p, date(2026, 1, 8), [p.resume])
    expected = next(o for o in p.options() if o.family == "baseline")
    assert row.baseline_extension == expected.extension_days
    assert row.baseline_tumour_delta == pytest.approx(expected.tumour.delta)


@pytest.mark.parametrize("changes", [dict(slot=1), dict(slot=0.5), dict(phase=1), dict(dose=-1)])
def test_bad_delivered_record(changes):
    f = dict(date="2026-01-06", dose=2)
    f.update(changes)
    with pytest.raises(ValueError):
        plan(dict(delivered=[f], missed_dates=WEEK6))


def test_history_is_authoritative_even_when_empty():
    assert not plan(dict(delivered=[], missed_dates=WEEK6)).delivered
    f = dict(date="2026-01-06", dose=2)
    for gap in (dict(delivered=[f, f]), dict(delivered=[f], extra_delivered=["2026-01-07"]),
                dict(delivered=[f], missed_dates=["2026-01-06"])):
        with pytest.raises(ValueError):
            plan(dict(resume_date="2026-01-08", **gap))


def test_explicit_bid_corrects_only_second_slot_and_keeps_original():
    first = dict(date="2026-01-05", dose=2)
    second = dict(first, slot=1)
    actual = dict(second, dose=1.8)
    gap = dict(delivered=[second, first], dose_errors=[actual], missed_dates=["2026-01-06"])
    p = plan(gap)
    assert [(f.slot, f.dose) for f in p.delivered] == [(0, 2), (1, 1.8)]
    assert [f.dose for f in p.delivered_intended] == [2, 2]
    assert p.remaining == 33 and p.dose_errors[0].slot == 1
    with pytest.raises(ValueError):
        plan(dict(gap, dose_errors=[actual, actual]))


@pytest.mark.parametrize("record", [None, dict(date="2026-02-30", dose=2),
                                    dict(date="2026-01-06", dose=float("nan"))])
def test_bad_delivery_is_a_reportable_validation_error(record):
    from rtgap.validation import ValidationError

    with pytest.raises(ValidationError):
        plan(dict(delivered=[record], missed_dates=WEEK6))


def test_custom_calendar_requires_unique_dates_and_an_existing_first_slot():
    p = plan()
    mon, tue = date(2026, 2, 16), date(2026, 2, 17)
    for days, bids in [([], []), ([mon, mon], []), ([mon], [tue]), ([mon], [mon, mon])]:
        with pytest.raises(ValueError):
            p.custom_option("test", days, bids, "dose", 2)
    for strategy in ["dose", "match_tumour"]:
        option = p.custom_option("test", [mon, tue], [mon, tue], strategy, 2)
        assert option.n_new == 4 and option.n_bid_days == 2
