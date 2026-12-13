"""Step 1 validation tests: analytics, calendar-safety in December, What-If, SARIMAX, memo."""

import os
from datetime import date

os.environ["GAIL_MARKET_OFFLINE"] = "1"

import pytest

from app.analytics import winter_decision as wd
from app.analytics.sarimax_linepack import cached_scenarios
from app.data import gail_data
from app.market import yahoo_feed
from app.market.analyst_outlook import outlook, to_usd_mmbtu
from app.render import v4_charts as ch
from app.render.forecast_vega import build_sarimax_vega_spec


@pytest.fixture(scope="module")
def base_ctx():
    live = yahoo_feed.live_snapshot()
    hist = yahoo_feed.price_history(5)
    book, plan, pol, sap = (
        gail_data.contract_book(),
        gail_data.supply_plan(),
        gail_data.policy(),
        gail_data.sap_position(),
    )
    outl = outlook(live["eurusd"])
    gap = wd.supply_gap(plan, book, live["usdinr"])
    econ = wd.contract_economics(live, book, pol, gap)
    strat = wd.evaluate_strategies(live, hist["rows"], outl["consensus_usd_mmbtu"]["TTF"], gap, book, pol)
    strat["analyst_check"] = wd.analysts_inside_fan(strat["ttf_fan_12m"], outl["forecasts"])
    pos = wd.internal_position(plan, book, pol, sap, gap, strat, live["usdinr"])
    return {
        "live": live,
        "hist": hist,
        "book": book,
        "plan": plan,
        "policy": pol,
        "sap": sap,
        "outlook": outl,
        "gap": gap,
        "econ": econ,
        "strategy": strat,
        "position": pos,
    }


def test_unit_conversions():
    assert yahoo_feed.ttf_eur_mwh_to_usd_mmbtu(34.12, 1.0) == pytest.approx(10.0)
    assert yahoo_feed.brent_to_usd_mmbtu(58.0) == pytest.approx(10.0)
    assert to_usd_mmbtu(11, "USD/mcf", 1.1) == pytest.approx(10.61, abs=0.01)


def test_winter_months_calendar_safe_in_december():
    # Regression test for V4 December KeyError bug
    dec_months = [m.strftime("%Y-%m") for m in yahoo_feed.winter_months(date(2026, 12, 13))]
    assert dec_months == ["2026-12", "2027-01", "2027-02"]
    jan_months = [m.strftime("%Y-%m") for m in yahoo_feed.winter_months(date(2027, 1, 10))]
    assert jan_months == ["2026-12", "2027-01", "2027-02"]
    sep_months = [m.strftime("%Y-%m") for m in yahoo_feed.winter_months(date(2026, 9, 24))]
    assert sep_months == ["2026-12", "2027-01", "2027-02"]


def test_recommendation_follows_policy_on_any_date(base_ctx):
    loose = dict(base_ctx["policy"], risk_limit_p95_overrun_inr_crore=1e9)
    s = wd.evaluate_strategies(
        base_ctx["live"],
        base_ctx["hist"]["rows"],
        base_ctx["outlook"]["consensus_usd_mmbtu"]["TTF"],
        base_ctx["gap"],
        base_ctx["book"],
        loose,
    )
    cheapest = min(s["strategies"], key=lambda x: x["expected_inr_crore"])
    assert s["recommended_id"] == cheapest["id"]
    assert s["min_cargoes_to_lock"] == 0


def test_what_if_qatar_restart_reduces_gap(base_ctx):
    g_jan = wd.supply_gap(base_ctx["plan"], base_ctx["book"], base_ctx["live"]["usdinr"], qatar_restart_month="2027-01")
    assert g_jan["total_cargoes_needed"] == 2  # only Dec-26 remains short


def test_what_if_risk_limit_flips_strategy(base_ctx):
    # At default ₹800 Cr -> LOCK_ALL; at ₹1,800 Cr -> HEDGE_HALF or WAIT
    s_default = base_ctx["strategy"]
    assert s_default["recommended_id"] == "LOCK_ALL"
    mid = dict(base_ctx["policy"], risk_limit_p95_overrun_inr_crore=1800)
    s_mid = wd.evaluate_strategies(
        base_ctx["live"],
        base_ctx["hist"]["rows"],
        base_ctx["outlook"]["consensus_usd_mmbtu"]["TTF"],
        base_ctx["gap"],
        base_ctx["book"],
        mid,
    )
    assert s_mid["recommended_id"] in ("HEDGE_HALF", "WAIT")


def test_charts_and_sarimax_build(base_ctx):
    assert ch.gap_chart(base_ctx["gap"])["$schema"].endswith("v5.json")
    assert ch.market_chart(base_ctx["live"], base_ctx["econ"], mask_contracts=True)["layer"]
    assert ch.history_chart(base_ctx["hist"]["rows"])["layer"]
    assert ch.outlook_chart(base_ctx["outlook"], base_ctx["live"])["layer"]
    assert ch.deadline_chart(base_ctx["position"])["layer"]
    assert ch.strategy_chart(base_ctx["strategy"])["layer"]

    sarimax = cached_scenarios(24)
    assert sarimax["pressure_deficit_hour_ahead"] is not None
    assert sarimax["with_swap_breach"] is False
    spec = build_sarimax_vega_spec(sarimax)
    assert spec["$schema"].endswith("v5.json")
