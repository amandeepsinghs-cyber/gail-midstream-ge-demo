"""Deterministic turn dispatcher for Q1–Q8, What-If sensitivity, RBAC filtering, and SAP approval.

Every calculation runs in Python; Gemini Live only narrates `spoken_summary` while the browser
renders the structured `AnswerContract` (KPIs, Vega-Lite charts, provenance, SAP preview).
"""

from __future__ import annotations

import asyncio
import hashlib
import logging
import threading
from datetime import datetime
from typing import Any, Dict, List, Optional

from app.analytics import winter_decision as wd
from app.analytics.sarimax_linepack import cached_scenarios as run_sarimax_cached
from app.contracts import AnswerContract, KpiTile, PersonaId, WhatIfRequest
from app.data import gail_data
from app.market import yahoo_feed
from app.market.analyst_outlook import outlook as analyst_outlook
from app.market.news_grounding import fetch_qatar_lng_news
from app.render import v4_charts as ch
from app.render.forecast_vega import build_sarimax_vega_spec
from app.synthesis.approval_memo import (
    build_and_publish_management_report,
    build_and_publish_memo,
)

logger = logging.getLogger("gail.turn_runner")

SRC_BOOK = "🏢 GAIL contract book (sample)"
SRC_GMS = "🏢 GAIL GMS nominations & Dahej inventory (sample)"
SRC_POLICY = "🏢 GAIL procurement policy: budget & board risk limit (sample)"
SRC_SAP = "🏢 RISE with SAP S/4HANA (Project Navodaya)"
SRC_SAP_POS = "🏢 SAP open purchase orders & LNG budget (sample)"
SRC_INV = "🏢 Dahej terminal inventory (sample)"
SRC_SCADA = "🏢 Yokogawa SCADA / Enterprise Cloud Historian (illustrative)"
SRC_ANALYSTS = "🌐 Published analyst forecasts (dated, sourced)"
SAMPLE_NOTE = "GAIL figures are sample data; your systems plug in here."

# In-memory staged PR ledger for demo sign-off workflow (never executes real ERP orders)
_STAGED_PRS: Dict[str, Dict[str, Any]] = {}
_CTX_LOCK = threading.Lock()
_BASE_CTX_CACHE: Dict[str, Any] = {}


def _market_src(live: Dict[str, Any]) -> str:
    return f"Market: {live.get('source_label', 'Yahoo Finance')}"


def build_context(
    *,
    risk_limit_inr_crore: Optional[float] = None,
    budget_usd_mmbtu: Optional[float] = None,
    lead_time_days: Optional[int] = None,
    qatar_restart_month: Optional[str] = None,
) -> Dict[str, Any]:
    """Assemble full analytical context; caches default context per live-price refresh (<5 ms)."""
    is_default = (
        risk_limit_inr_crore is None
        and budget_usd_mmbtu is None
        and lead_time_days is None
        and (qatar_restart_month is None or qatar_restart_month == "none")
    )
    live = yahoo_feed.live_snapshot()
    cache_key = f"{live.get('as_of_ist')}|{live.get('source_mode')}"
    if is_default:
        with _CTX_LOCK:
            if _BASE_CTX_CACHE.get("key") == cache_key:
                return _BASE_CTX_CACHE["ctx"]

    hist = yahoo_feed.price_history(5)
    book = gail_data.contract_book()
    plan = gail_data.supply_plan()
    pol = gail_data.policy()
    sap = gail_data.sap_position()

    if risk_limit_inr_crore is not None:
        pol["risk_limit_p95_overrun_inr_crore"] = float(risk_limit_inr_crore)
    if budget_usd_mmbtu is not None:
        pol["winter_budget_delivered_usd_mmbtu"] = float(budget_usd_mmbtu)
    if lead_time_days is not None:
        pol["cargo_procurement_lead_time_days"] = int(lead_time_days)

    outl = analyst_outlook(live["eurusd"])
    gap = wd.supply_gap(plan, book, live["usdinr"], qatar_restart_month=qatar_restart_month)
    econ = wd.contract_economics(live, book, pol, gap)
    strat = wd.evaluate_strategies(live, hist["rows"], outl["consensus_usd_mmbtu"]["TTF"], gap, book, pol)
    strat["analyst_check"] = wd.analysts_inside_fan(strat["ttf_fan_12m"], outl["forecasts"])
    position = wd.internal_position(plan, book, pol, sap, gap, strat, live["usdinr"])
    ctx = {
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
        "position": position,
    }
    if is_default:
        with _CTX_LOCK:
            _BASE_CTX_CACHE["key"] = cache_key
            _BASE_CTX_CACHE["ctx"] = ctx
    return ctx


def warm_caches() -> None:
    """Pre-warm Yahoo feed, GCS internal files, Monte Carlo, news, and SARIMAX on startup."""
    try:
        build_context()
        fetch_qatar_lng_news()
        run_sarimax_cached(24)
        logger.info("Startup cache warmup complete")
    except Exception as e:
        logger.warning("Startup cache warmup partial: %s", e)


def _mask_commercial(persona: PersonaId) -> bool:
    return persona == "control_room_engineer"


# --------------------------------------------------------------------------- Q1–Q8 Builders

def build_q1_gap(c: Dict[str, Any], persona: PersonaId) -> AnswerContract:
    g = c["gap"]
    news = fetch_qatar_lng_news()
    fm = "; ".join(f"{f['counterparty']}: {f['cargoes_per_month']} cargoes/month" for f in g["force_majeure_contracts"])
    spoken = (
        f"Because of the Qatar LNG force majeure, GAIL is short {g['total_cargoes_needed']} cargoes, "
        f"or {g['total_gap_tbtu']} TBtu across December to February. "
        f"{news['headline']} "
        f"Priority fertilizer and city gas customers stay protected, and every one-dollar move in gas price "
        f"costs ₹{g['exposure_inr_crore_per_usd1']:,.0f} crore on the replacement volume."
    )
    news_md = "\n".join(f"  - {b}" for b in news["bullets"])
    body = (
        f"**Winter supply gap:** {g['total_cargoes_needed']} cargoes ({g['total_gap_tbtu']} TBtu, ~{g['avg_gap_mmscmd']} MMSCMD or {g['gap_pct_of_demand']}% of demand) across Dec–Feb.\n\n"
        f"- **Force majeure:** {fm}\n"
        f"- **Latest news ({news['source_label']}):**\n{news_md}\n"
        f"- **Priority protection:** Fertilizer and City Gas remain covered; without replacement cargoes, non-priority industrial/power/refinery customers face a **{g['curtailment_if_not_covered_pct_of_non_priority']}%** cut.\n"
        f"- **Price sensitivity:** Every **$1/MMBtu** shift = **₹{g['exposure_inr_crore_per_usd1']:,.0f} Cr** on the open gap."
    )
    return AnswerContract(
        screen_id="q1_gap",
        title="Impact of the Qatar Force Majeure on Winter Supply",
        subtitle="GAIL contract book × winter customer nominations × Dahej inventory × live news",
        spoken_summary=spoken,
        markdown_body=body,
        kpis=[
            KpiTile(label="Winter Supply Gap", value=f"{g['total_cargoes_needed']} cargoes", delta=f"{g['total_gap_tbtu']} TBtu (Dec–Feb)", tone="danger", source_tag="gail"),
            KpiTile(label="Demand Exposed", value=f"{g['gap_pct_of_demand']}%", delta=f"~{g['avg_gap_mmscmd']} MMSCMD", tone="warn", source_tag="gail"),
            KpiTile(label="Priority Customers", value="Protected", delta="Fertilizer + CGD covered", tone="good", source_tag="gail"),
            KpiTile(label="Exposure per $1", value=f"₹{g['exposure_inr_crore_per_usd1']:,.0f} Cr", delta="per $1/MMBtu move", tone="danger", source_tag="joined"),
        ],
        charts=[ch.gap_chart(g)],
        sources=[SRC_BOOK, SRC_GMS, news["source_label"]],
        data_note=SAMPLE_NOTE,
        follow_ups=[
            "Check our own position: inventory and customer commitments",
            "What is gas costing today for our contracts and budget?",
        ],
        extra={"news": news},
    )


def build_q2_position(c: Dict[str, Any], persona: PersonaId) -> AnswerContract:
    p = c["position"]
    inv, cu, sp, nd = p["inventory"], p["customers"], p["sap"], p["next_deadline"]
    deadline_txt = f"{nd['decide_by']} ({nd['days']} days away)" if nd else "all deadlines passed"
    spoken = (
        f"Our December replacement cargoes must be contracted by {deadline_txt}. "
        f"Dahej tanks hold {inv['usable_tbtu']} TBtu of usable stock, which cannot absorb a missed month, "
        f"no open SAP purchase order covers the 6-cargo gap, and approval sits with the {p['approver_for_lock_all']}."
    )
    po_lines = "\n".join(f"  - PO `{o['po']}` · {o['vendor']} · {o['cargoes']} cargoes · **{o['status']}**" for o in sp["open_pos"])
    body = (
        f"**Contracting deadline ({p['lead_time_days']}-day lead time):** {nd['month']} cargoes must be contracted by **{deadline_txt}**.\n\n"
        f"- **Dahej inventory:** {inv['current_tbtu']} TBtu total, **{inv['usable_tbtu']} TBtu usable** ({inv['cover_days']} days cover) — **{'cannot' if not inv['can_absorb_a_missed_month'] else 'can'}** absorb a missed month ({inv['one_month_gap_tbtu']} TBtu).\n"
        f"- **Customer commitments:** {', '.join(cu['must_supply_sectors'])} are must-supply ({cu['must_supply_mmscmd']:.0f} of {cu['total_demand_mmscmd']:.0f} MMSCMD); firm shortfall compensation ≈ **₹{cu['compensation_per_missed_cargo_inr_crore']:,.0f} Cr/cargo**.\n"
        f"- **SAP open orders ({sp['gap_still_open_cargoes']} gap cargoes uncovered):**\n{po_lines}\n"
        f"- **SAP budget & governance:** Replacement budget **₹{sp['budget_inr_crore']:,.0f} Cr** (₹{sp['committed_inr_crore']:,.0f} Cr committed) · Board risk limit **₹{p['risk_limit_inr_crore']:,.0f} Cr** · Approver: **{p['approver_for_lock_all']}**."
    )
    return AnswerContract(
        screen_id="q2_position",
        title="GAIL Internal Position: Inventory, Customers & SAP",
        subtitle="Internal GAIL systems only — data no market terminal has",
        spoken_summary=spoken,
        markdown_body=body,
        kpis=[
            KpiTile(label="Next Deadline", value=nd["decide_by"] if nd else "Passed", delta=f"{nd['days']} days left ({nd['month']})" if nd else "Forced lock", tone="danger", source_tag="gail"),
            KpiTile(label="Dahej Usable Stock", value=f"{inv['usable_tbtu']} TBtu", delta="Cannot cover 1 missed month" if not inv["can_absorb_a_missed_month"] else "Covers 1 month", tone="warn", source_tag="gail"),
            KpiTile(label="SAP Uncovered Gap", value=f"{sp['gap_still_open_cargoes']} cargoes", delta="Qatar PO blocked (FM)", tone="danger", source_tag="gail"),
            KpiTile(label="DoA Approver", value=p["approver_for_lock_all"], delta=f"Budget ₹{sp['budget_inr_crore']:,.0f} Cr", tone="neutral", source_tag="gail"),
        ],
        charts=[ch.deadline_chart(p)],
        sources=[SRC_INV, SRC_GMS, SRC_SAP_POS, SRC_POLICY],
        data_note=SAMPLE_NOTE,
        follow_ups=[
            "What is gas costing today, and what does that mean for our contracts and budget?",
            "Run the Monte Carlo simulation now",
        ],
    )


def build_q3_market(c: Dict[str, Any], persona: PersonaId) -> AnswerContract:
    live, econ, sp = c["live"], c["econ"], c["position"]["sap"]
    masked = _mask_commercial(persona)
    over = sp["lock_all_vs_budget_inr_crore"]
    budget_line = (
        f"Locking in all {c['gap']['total_cargoes_needed']} replacement cargoes at winter futures costs "
        f"₹{sp['lock_all_cost_inr_crore']:,.0f} Cr — ₹{abs(over):,.0f} Cr {'over' if over > 0 else 'under'} "
        f"the ₹{sp['budget_inr_crore']:,.0f} Cr SAP replacement budget."
    )
    if masked:
        spoken = (
            f"Live market benchmarks show Henry Hub at ${live['henry_hub_usd_mmbtu']:.2f}, "
            f"European TTF at ${live['ttf_usd_mmbtu']:.2f} per MMBtu, and Brent at ${live['brent_usd_bbl']:.1f}. "
            f"GAIL's private contract formulas are restricted to Marketing and Finance roles."
        )
        body = (
            f"**Live benchmarks ({live['source_label']}):** Henry Hub **${live['henry_hub_usd_mmbtu']:.2f}** · "
            f"TTF **€{live['ttf_eur_mwh']:.1f}/MWh (${live['ttf_usd_mmbtu']:.2f})** · Brent **${live['brent_usd_bbl']:.1f}** · ₹{live['usdinr']:.2f}/$.\n\n"
            f"🔒 **RBAC Notice:** Commercial LNG contract landed-cost formulas (`LT-US-01`, `LT-QATAR-01`) are hidden for the *Control Room Engineer* role."
        )
        kpis = [
            KpiTile(label="Henry Hub (US)", value=f"${live['henry_hub_usd_mmbtu']:.2f}", delta="USD/MMBtu", source_tag="market"),
            KpiTile(label="TTF (Europe)", value=f"${live['ttf_usd_mmbtu']:.2f}", delta=f"€{live['ttf_eur_mwh']:.1f}/MWh", tone="danger", source_tag="market"),
            KpiTile(label="Brent Crude", value=f"${live['brent_usd_bbl']:.1f}", delta=f"Parity ${live['brent_usd_mmbtu']:.2f}", source_tag="market"),
            KpiTile(label="Contract Formulas", value="Restricted", delta="Marketing & Finance only", tone="warn", source_tag="gail"),
        ]
        masked_fields = ["avg_us_contract_landed_usd_mmbtu", "avg_qatar_contract_landed_usd_mmbtu", "formulas"]
    else:
        spoken = (
            f"Today Henry Hub is ${live['henry_hub_usd_mmbtu']:.2f}, European TTF is ${live['ttf_usd_mmbtu']:.2f} per MMBtu, "
            f"and Brent is ${live['brent_usd_bbl']:.1f}. Our US contract cargo lands at ${econ['avg_us_contract_landed_usd_mmbtu']:.2f} "
            f"versus ${econ['avg_spot_replacement_usd_mmbtu']:.2f} spot, and locking in all 6 replacement cargoes sits "
            f"₹{abs(over):,.0f} crore {'over' if over > 0 else 'under'} our SAP budget."
        )
        body = (
            f"**Live market ({live['source_label']}):** Henry Hub **${live['henry_hub_usd_mmbtu']:.2f}** · "
            f"TTF **€{live['ttf_eur_mwh']:.1f}/MWh (${live['ttf_usd_mmbtu']:.2f})** · Brent **${live['brent_usd_bbl']:.1f}** · ₹{live['usdinr']:.2f}/$.\n\n"
            f"- **US contract advantage:** Our US cargo lands at **${econ['avg_us_contract_landed_usd_mmbtu']:.2f}** vs **${econ['avg_spot_replacement_usd_mmbtu']:.2f}** spot replacement (worth **₹{econ['us_cargo_value_each_inr_crore']:,.0f} Cr/cargo**).\n"
            f"- **Qatar outage impact:** Replacing lost Qatar cargoes at spot adds **₹{econ['qatar_outage_extra_cost_inr_crore']:,.0f} Cr** this winter.\n"
            f"- **SAP budget check:** {budget_line}"
        )
        kpis = [
            KpiTile(label="TTF Live", value=f"${live['ttf_usd_mmbtu']:.2f}", delta=f"€{live['ttf_eur_mwh']:.1f}/MWh", tone="danger", source_tag="market"),
            KpiTile(label="US Contract Landed", value=f"${econ['avg_us_contract_landed_usd_mmbtu']:.2f}", delta=f"vs ${econ['avg_spot_replacement_usd_mmbtu']:.2f} spot", tone="good", source_tag="joined"),
            KpiTile(label="Qatar Outage Cost", value=f"₹{econ['qatar_outage_extra_cost_inr_crore']:,.0f} Cr", delta="Extra winter cost", tone="danger", source_tag="joined"),
            KpiTile(label="Lock-In vs Budget", value=f"{'+' if over >= 0 else '-'}₹{abs(over):,.0f} Cr", delta=f"Total ₹{sp['lock_all_cost_inr_crore']:,.0f} Cr", tone="warn" if over > 0 else "good", source_tag="joined"),
        ]
        masked_fields = []
    return AnswerContract(
        screen_id="q3_market",
        title="Live Gas Market & GAIL Contract Economics",
        subtitle=live.get("source_label", ""),
        spoken_summary=spoken,
        markdown_body=body,
        kpis=kpis,
        charts=[ch.market_chart(live, econ, mask_contracts=masked)],
        sources=[_market_src(live), SRC_BOOK, SRC_SAP_POS],
        data_note="JKM is licensed (Platts); India spot estimated as TTF + $0.50 + regas. " + SAMPLE_NOTE,
        follow_ups=[
            "How have gas prices moved over the last 5 years?",
            "What do the experts expect for 2027?",
        ],
        rbac_masked_fields=masked_fields,
    )


def _parse_history_months(q: str, explicit_months: Optional[int] = None) -> int:
    if explicit_months and explicit_months > 0:
        return min(60, max(3, int(explicit_months)))
    if any(k in q for k in ("6 month", "six month", "half year", "che mahine", "chhe mahine")):
        return 6
    if any(k in q for k in ("3 month", "three month", "quarter", "teen mahine")):
        return 3
    if any(k in q for k in ("1 year", "one year", "past year", "last year", "12 month", "ek saal", "1 saal")):
        return 12
    if any(k in q for k in ("2 year", "two year", "24 month", "do saal")):
        return 24
    if any(k in q for k in ("3 year", "three year", "36 month", "teen saal")):
        return 36
    return 60


def build_q4_history(
    c: Dict[str, Any], persona: PersonaId, *, window_months: int = 60
) -> AnswerContract:
    all_rows = c["hist"]["rows"]
    if window_months >= 60:
        rows = all_rows
        label = "5 years"
        title_prefix = "5-Year"
    else:
        n_weeks = max(8, int(round(window_months * 52 / 12)))
        rows = all_rows[-n_weeks:]
        if window_months == 12:
            label, title_prefix = "1 year", "1-Year"
        elif window_months % 12 == 0:
            yrs = window_months // 12
            label, title_prefix = f"{yrs} years", f"{yrs}-Year"
        else:
            label, title_prefix = f"{window_months} months", f"{window_months}-Month"

    peak = max(rows, key=lambda r: r["ttf_usd_mmbtu"])
    low = min(rows, key=lambda r: r["ttf_usd_mmbtu"])
    spreads = [r["ttf_usd_mmbtu"] - r["henry_hub"] for r in rows]
    stats = wd.ttf_stats(rows)
    vol_pct = round(stats["annual_vol"] * 100, 0)
    spoken = (
        f"Over the past {label}, European TTF peaked at ${peak['ttf_usd_mmbtu']:.1f} (week of {peak['date']}), "
        f"touched a low of ${low['ttf_usd_mmbtu']:.1f}, and sits at ${rows[-1]['ttf_usd_mmbtu']:.1f} per MMBtu today, "
        f"with an annualised volatility of {vol_pct:.0f} percent."
    )
    body = (
        f"**Period:** {rows[0]['date']} to {rows[-1]['date']} ({len(rows)} weekly closes · past {label}).\n\n"
        f"- **Period peak:** **${peak['ttf_usd_mmbtu']:.1f}/MMBtu** (€{peak['ttf_eur_mwh']:.0f}/MWh) in week of {peak['date']}.\n"
        f"- **Period low:** **${low['ttf_usd_mmbtu']:.1f}/MMBtu** in week of {low['date']}.\n"
        f"- **Europe–US spread today:** **${spreads[-1]:.2f}/MMBtu** (period average ${sum(spreads)/len(spreads):.2f}).\n"
        f"- **Annualised TTF volatility ({label}):** **{vol_pct:.0f}%/year**."
    )
    return AnswerContract(
        screen_id="q4_history",
        title=f"{title_prefix} Gas Price History & Volatility",
        subtitle=f"{rows[0]['date']} to {rows[-1]['date']} ({len(rows)} weeks)",
        spoken_summary=spoken,
        markdown_body=body,
        kpis=[
            KpiTile(label=f"{title_prefix} TTF Peak", value=f"${peak['ttf_usd_mmbtu']:.1f}", delta=peak["date"], tone="danger", source_tag="market"),
            KpiTile(label="TTF Today", value=f"${rows[-1]['ttf_usd_mmbtu']:.2f}", delta=f"Low ${low['ttf_usd_mmbtu']:.1f}", tone="warn", source_tag="market"),
            KpiTile(label="TTF–HH Spread", value=f"${spreads[-1]:.2f}", delta=f"Avg ${sum(spreads)/len(spreads):.2f}", source_tag="market"),
            KpiTile(label="Annual Volatility", value=f"{vol_pct:.0f}%", delta=f"Past {label}", tone="danger", source_tag="market"),
        ],
        charts=[ch.history_chart(rows, period_label=label)],
        sources=[_market_src(c["hist"])],
        data_note="Weekly front-month settlements converted with historical EUR/USD.",
        follow_ups=[
            "Show me the price for the past 1 year" if window_months != 12 else "Show me the full 5-year price history",
            "What do the experts expect for next year?",
            "Run the Monte Carlo simulation to decide lock-in now vs buy later",
        ],
    )


def build_q5_outlook(c: Dict[str, Any], persona: PersonaId) -> AnswerContract:
    o, live = c["outlook"], c["live"]
    ttf_rows = [r for r in o["forecasts"] if r["benchmark"] == "TTF"]
    cons_eur = o["consensus_ttf_eur_mwh"]
    cons_usd = o["consensus_usd_mmbtu"]["TTF"]
    spoken = (
        f"Published forecasts from Bank of America, Goldman Sachs, and Fitch put the 2027 TTF consensus at "
        f"€{cons_eur}/MWh, or ${cons_usd:.1f} per MMBtu — well below today's winter futures, "
        f"but analysts disagree widely from €31 to €100 per MWh, so waiting is a high-variance bet."
    )
    lines = "\n".join(
        f"- **{r['institution']}** ({r['published']}): {r['period']} = **{r['value']} {r['unit']}** (≈ ${r['value_usd_mmbtu']:.2f}/MMBtu) — _{r.get('note', '')}_"
        for r in ttf_rows
    )
    body = f"**Published TTF forecasts (collected {o.get('collected_on')}):**\n{lines}\n\n- **2027 Consensus:** €{cons_eur}/MWh (${cons_usd:.2f}/MMBtu) vs Dec futures €{live['winter_futures'][0]['TTF']:.1f}/MWh."
    return AnswerContract(
        screen_id="q5_outlook",
        title="Analyst Price Outlook & 2027 Consensus",
        subtitle=f"Dated institutional forecasts collected {o.get('collected_on')}",
        spoken_summary=spoken,
        markdown_body=body,
        kpis=[
            KpiTile(label="2027 TTF Consensus", value=f"${cons_usd:.2f}", delta=f"€{cons_eur}/MWh median", tone="good", source_tag="market"),
            KpiTile(label="Dec Winter Futures", value=f"€{live['winter_futures'][0]['TTF']:.1f}", delta="EUR/MWh today", tone="danger", source_tag="market"),
            KpiTile(label="Henry Hub 2027", value=f"${o['consensus_usd_mmbtu']['HENRY_HUB']:.2f}", delta="EIA & Enverus", source_tag="market"),
            KpiTile(label="Brent 2027", value=f"${o['consensus_brent_usd_bbl']:.0f}/bbl", delta="EIA & Fitch", source_tag="market"),
        ],
        charts=[ch.outlook_chart(o, live)],
        sources=[SRC_ANALYSTS, _market_src(live)],
        data_note="Verify each analyst citation before external publication.",
        follow_ups=[
            "Run the 10,000-path Monte Carlo simulation and test all three options",
            "What if our board risk limit were ₹1,800 Cr?",
        ],
    )


def build_q6_montecarlo(c: Dict[str, Any], persona: PersonaId, *, is_what_if: bool = False) -> AnswerContract:
    s, g, p, live = c["strategy"], c["gap"], c["position"], c["live"]
    budget_ttf = s["budget_usd_mmbtu"] - (s["months"][0]["lock_in_usd_mmbtu"] - live["winter_futures"][0]["TTF_usd_mmbtu"])
    rs = wd.risk_statement(s)
    spoken = (
        f"To decide whether to lock in the price now or buy later, I simulated {s['paths']:,} winter price paths "
        f"using {s['ttf_annual_vol_pct']:.0f} percent volatility against GAIL's ₹{s['risk_limit_inr_crore']:,.0f} crore risk limit. "
        f"Recommendation: {s['recommended_label']}. {rs} The model frames the risk; the decision is yours."
    )
    table_rows = "\n".join(
        f"| {'**' + x['label'] + '** (Recommended)' if x['id'] == s['recommended_id'] else x['label']} "
        f"| ₹{x['expected_inr_crore']:,.0f} Cr "
        f"| ₹{x['p5_inr_crore']:,.0f} – ₹{x['p95_inr_crore']:,.0f} Cr "
        f"| {'+' if x['p95_overrun_vs_budget_inr_crore'] >= 0 else '-'}₹{abs(x['p95_overrun_vs_budget_inr_crore']):,.0f} Cr "
        f"| {'Within ₹' + format(s['risk_limit_inr_crore'], ',.0f') + ' Cr limit' if x['within_risk_limit'] else 'Breaches risk limit'} |"
        for x in s["strategies"]
    )
    wait = next(x for x in s["strategies"] if x["id"] == "WAIT")
    rec = next(x for x in s["strategies"] if x["id"] == s["recommended_id"])
    body = (
        f"**Decision Question:** Should GAIL **lock in the replacement LNG price now** at winter futures, **lock in 50% now / buy 50% later**, or **buy later** month by month before each contracting deadline?\n\n"
        f"| Procurement Option | Expected Cost | 5th–95th Percentile | Bad-Winter (P95) vs Budget | Board Risk Limit |\n"
        f"|---|---|---|---|---|\n"
        f"{table_rows}\n\n"
        f"- **Verdict:** **{s['recommended_label']}** ({s['total_cargoes']} cargoes · DoA Approver: **{p['approver_for_lock_all']}**).\n"
        f"- **Risk trade-off:** {rs}\n"
        f"- **Minimum to lock within limit:** {s['min_cargoes_to_lock']} of {s['total_cargoes']} cargoes · Analyst sanity check: {s['analyst_check']['inside']} of {s['analyst_check']['total']} inside simulated range."
    )
    return AnswerContract(
        screen_id="q6_montecarlo",
        title="Monte Carlo Decision: Lock In Price Now vs. Buy Later (What-If)" if is_what_if else "Monte Carlo Decision: Lock In Price Now vs. Buy Later",
        subtitle=f"{s['paths']:,} paths · {s['ttf_annual_vol_pct']:.0f}% TTF vol · Risk limit ₹{s['risk_limit_inr_crore']:,.0f} Cr · Budget ${s['budget_usd_mmbtu']}/MMBtu · Seed {s['seed']}",
        spoken_summary=spoken,
        markdown_body=body,
        kpis=[
            KpiTile(label="Decision", value=s["recommended_label"].split(":")[0], delta=f"Min lock: {s['min_cargoes_to_lock']}/{s['total_cargoes']} cargoes", tone="good", source_tag="joined"),
            KpiTile(label="Lock-In / Rec Cost", value=f"₹{rec['expected_inr_crore']:,.0f} Cr", delta=f"Bad winter P95: ₹{rec['p95_inr_crore']:,.0f} Cr", tone="good" if rec["within_risk_limit"] else "danger", source_tag="joined"),
            KpiTile(label="Buy-Later Worst Case", value=f"₹{wait['p95_inr_crore']:,.0f} Cr", delta=f"+₹{wait['p95_overrun_vs_budget_inr_crore']:,.0f} Cr vs budget", tone="danger", source_tag="joined"),
            KpiTile(label="DoA Approver", value=p["approver_for_lock_all"], delta=f"Limit ₹{s['risk_limit_inr_crore']:,.0f} Cr", tone="neutral", source_tag="gail"),
        ],
        charts=[
            ch.fan_chart(s, c["hist"]["rows"][-52:], c["outlook"], live, budget_ttf),
            ch.strategy_chart(s),
        ],
        sources=[_market_src(live), SRC_ANALYSTS, SRC_BOOK, SRC_INV, SRC_SAP_POS, SRC_POLICY],
        data_note=SAMPLE_NOTE,
        follow_ups=[
            "Prepare the approval memo and stage it in SAP",
            "Build a full management report of this analysis",
        ],
        extra={
            "what_if_defaults": {
                "risk_limit_inr_crore": s["risk_limit_inr_crore"],
                "budget_usd_mmbtu": s["budget_usd_mmbtu"],
                "lead_time_days": s["lead_time_days"],
                "qatar_restart_month": g.get("qatar_restart_month", "none"),
            }
        },
    )


def stage_purchase_requisition(c: Dict[str, Any]) -> Dict[str, Any]:
    s, pol, live, book = c["strategy"], c["policy"], c["live"], c["book"]
    n_lock = (
        s["total_cargoes"]
        if s["recommended_id"] == "LOCK_ALL" or s["min_cargoes_to_lock"] is None
        else max(s["min_cargoes_to_lock"], 0)
    )
    lines, remaining = [], n_lock
    for m in s["months"]:
        take = min(m["cargoes"], remaining)
        remaining -= take
        if take:
            value = wd.inr_crore(take * book["cargo_size_mmbtu"] * m["lock_in_usd_mmbtu"], live["usdinr"])
            lines.append(
                {
                    "item": f"{len(lines) + 1:02d}0",
                    "material": pol["sap"]["material"],
                    "description": f"LNG cargo DES Dahej, {m['label']} delivery",
                    "quantity": f"{take} × {book['cargo_size_mmbtu'] / 1e6:.1f} TBtu",
                    "price_basis": f"TTF {m['label']} futures + ${pol['india_spot_premium_to_ttf_usd_mmbtu']:.2f} + regas",
                    "indicative_usd_mmbtu": m["lock_in_usd_mmbtu"],
                    "indicative_inr_crore": round(value, 0),
                }
            )
    now = datetime.now()
    pr_num = f"PR-{int(hashlib.sha1(now.isoformat().encode()).hexdigest(), 16) % 10**8:08d}"
    total = round(sum(li["indicative_inr_crore"] for li in lines), 0)
    approver = wd.approver_for(total, pol)
    pr = {
        "pr_number": pr_num,
        "system": pol["sap"]["system"],
        "document_type": pol["sap"]["document_type"],
        "purchasing_org": pol["sap"]["purchasing_org"],
        "plant": pol["sap"]["plant"],
        "gl_account": pol["sap"]["gl_account"],
        "cost_center": pol["sap"]["cost_center"],
        "lines": lines,
        "cargoes": n_lock,
        "total_indicative_inr_crore": total,
        "status": f"AWAITING APPROVAL · {approver}",
        "signed_by": None,
        "signed_at": None,
        "approver": approver,
        "created_at": now.strftime("%Y-%m-%d %H:%M"),
        "audit_hash": hashlib.sha256(f"{pr_num}|{total}|{live['as_of_ist']}".encode()).hexdigest()[:16],
    }
    _STAGED_PRS[pr_num] = pr
    return pr


def sign_purchase_requisition(pr_number: str, approver_name: str) -> Optional[Dict[str, Any]]:
    pr = _STAGED_PRS.get(pr_number)
    if not pr:
        return None
    pr["status"] = f"APPROVED (DEMO) · {approver_name}"
    pr["signed_by"] = approver_name
    pr["signed_at"] = datetime.now().strftime("%Y-%m-%d %H:%M:%S IST")
    return pr


def build_q7_approval(c: Dict[str, Any], persona: PersonaId) -> AnswerContract:
    pr = stage_purchase_requisition(c)
    memo = build_and_publish_memo(c, pr)
    s = c["strategy"]
    spoken = (
        f"I have prepared the executive approval memo and staged SAP purchase requisition {pr['pr_number']} "
        f"for {pr['cargoes']} cargoes worth ₹{pr['total_indicative_inr_crore']:,.0f} crore, routed to the {pr['approver']}. "
        f"Status is awaiting approval — nothing is executed until a human signs off."
    )
    body = (
        f"**SAP Purchase Requisition `{pr['pr_number']}`** · Status: **{pr['status']}**\n\n"
        f"- **System:** {pr['system']} · Plant `{pr['plant']}` · GL `{pr['gl_account']}`\n"
        f"- **Recommended action:** {s['recommended_label']} ({pr['cargoes']} cargoes, indicative **₹{pr['total_indicative_inr_crore']:,.0f} Cr**)\n"
        f"- **Governance audit hash:** `{pr['audit_hash']}` · Click **Preview Approval Memo** to inspect or simulate sign-off."
    )
    return AnswerContract(
        screen_id="q7_approval",
        title="Executive Approval Memo & Staged SAP Requisition",
        subtitle=f"{pr['system']} · {pr['pr_number']}",
        spoken_summary=spoken,
        markdown_body=body,
        kpis=[
            KpiTile(label="SAP PR Number", value=pr["pr_number"], delta="Staged (NB)", tone="good", source_tag="gail"),
            KpiTile(label="Status", value="AWAITING APPROVAL", delta="Human-in-the-loop", tone="warn", source_tag="gail"),
            KpiTile(label="Indicative Value", value=f"₹{pr['total_indicative_inr_crore']:,.0f} Cr", delta=f"{pr['cargoes']} cargoes", source_tag="joined"),
            KpiTile(label="Approver (DoA)", value=pr["approver"], delta=f"Hash {pr['audit_hash'][:8]}", tone="neutral", source_tag="gail"),
        ],
        charts=[],
        sources=[SRC_SAP, SRC_POLICY, _market_src(c["live"])],
        data_note="Nothing is executed until approved in RISE with SAP S/4HANA.",
        follow_ups=[
            "Can the HVJ pipeline carry the extra Dahej volume?",
            "Why do we need Google Cloud for this?",
        ],
        extra={"pr": pr, "memo_url": memo["url"], "memo_html": memo["html"], "memo_published": memo["published"]},
    )


def build_q8_pipeline(persona: PersonaId) -> AnswerContract:
    fc = run_sarimax_cached(24)
    sp = fc["setpoint_recommendation"]
    spoken = (
        f"Our SARIMAX line-pack model fitted on {fc['fitted_on_hours']} hours of Chhainsa SCADA data shows that "
        f"without action, pressure breaches the 76 kilogram per square centimetre floor at T plus {fc['pressure_deficit_hour_ahead']} hours. "
        f"With the Dahej LNG send-out and a {sp['throughput_adjustment_pct']} percent Vijaipur throughput ramp, pressure stays safely above {fc['with_swap_minimum_kg_cm2']}."
    )
    body = (
        f"**Model:** {fc['model_type']} (48h→24h hold-out back-test error **{fc['backtest_mape_pct']}%**).\n\n"
        f"- **Without action:** Breaches 76.0 kg/cm² floor at **T+{fc['pressure_deficit_hour_ahead']}h** (min {fc['minimum_predicted_pressure_kg_cm2']} kg/cm²).\n"
        f"- **With Dahej LNG send-out:** Stays ≥ **{fc['with_swap_minimum_kg_cm2']} kg/cm²** (even 95% lower bound stays safe).\n"
        f"- **Vijaipur compressor setpoint:** Increase throughput **+{sp['throughput_adjustment_pct']}%** to {sp['recommended_vijaipur_throughput_mmscmd']} MMSCMD (Project Sanchay savings ≈ ₹{sp['annualized_sanchay_inr_crores']} Cr/yr)."
    )
    return AnswerContract(
        screen_id="q8_pipeline",
        title="HVJ Pipeline Verification: Chhainsa SARIMAX Line-Pack",
        subtitle="Operations pivot · 72h historian + 24h dual-scenario forecast",
        spoken_summary=spoken,
        markdown_body=body,
        kpis=[
            KpiTile(label="Without Action Min", value=f"{fc['minimum_predicted_pressure_kg_cm2']} kg/cm²", delta=f"Breach at T+{fc['pressure_deficit_hour_ahead']}h", tone="danger", source_tag="gail"),
            KpiTile(label="With LNG Send-Out", value=f"{fc['with_swap_minimum_kg_cm2']} kg/cm²", delta="Above 76.0 floor", tone="good", source_tag="gail"),
            KpiTile(label="Back-Test Error", value=f"{fc['backtest_mape_pct']}%", delta="48h→24h hold-out", tone="good", source_tag="gail"),
            KpiTile(label="Vijaipur Setpoint", value=f"+{sp['throughput_adjustment_pct']}%", delta=f"→ {sp['recommended_vijaipur_throughput_mmscmd']} MMSCMD", tone="neutral", source_tag="gail"),
        ],
        charts=[build_sarimax_vega_spec(fc)],
        sources=[SRC_SCADA],
        data_note="Illustrative +4.0 MMSCMD HVJ hydraulic scenario from SCADA historian.",
        follow_ups=["Back to Monte Carlo decision", "Prepare the approval memo"],
    )


def build_why_gemini(c: Dict[str, Any]) -> AnswerContract:
    spoken = (
        "Bloomberg knows global gas prices, and SAP knows GAIL's contracts and budget, "
        "but neither can combine them into one risk-checked decision. "
        "Google Cloud joins both live, enforces role-based permissions, and stages the SAP requisition for a human to approve."
    )
    return AnswerContract(
        screen_id="why_gemini",
        title="Why Google Cloud & Gemini for GAIL?",
        subtitle="Bloomberg knows the market · SAP knows GAIL · Only Gemini puts them in one decision",
        spoken_summary=spoken,
        markdown_body=(
            "| Capability | Market Terminal (Bloomberg) | ERP (SAP S/4HANA) | **GAIL Decision Intelligence (Google Cloud)** |\n"
            "|---|---|---|---|\n"
            "| Live TTF / HH / Brent + 5Y vol | ✅ | ❌ | ✅ Live Yahoo + GCS safety net |\n"
            "| GAIL contracts, tanks, SAP POs & DoA | ❌ | ✅ | ✅ Joined with RBAC masking |\n"
            "| 10,000-path Monte Carlo vs Risk Limit | ❌ | ❌ | ✅ Deterministic Python + live What-If |\n"
            "| Bilingual voice + staged SAP PR | ❌ | ❌ | ✅ Gemini Live (`en-IN`/`hi-IN`) + Human Sign-Off |"
        ),
        kpis=[
            KpiTile(label="Systems Joined", value="6+", delta="Contracts, GMS, Dahej, SAP, Yahoo, News", tone="good", source_tag="joined"),
            KpiTile(label="Decision Latency", value="<200 ms", delta="10,000 Monte Carlo paths", tone="good", source_tag="joined"),
            KpiTile(label="Governance", value="Human-in-Loop", delta="RBAC + DoA + Audit Hash", tone="good", source_tag="gail"),
        ],
        sources=[SRC_BOOK, SRC_SAP, _market_src(c["live"])],
        follow_ups=["Show the winter supply gap", "Run the Monte Carlo simulation"],
    )


def build_hedging_qa(c: Dict[str, Any]) -> AnswerContract:
    s = c["strategy"]
    spoken = (
        f"Yes, GAIL can buy call options or a price cap under its commodity risk policy, "
        f"but two factors mean it does not change today's call: at {s['ttf_annual_vol_pct']:.0f} percent volatility, "
        f"option premiums for 6 cargoes run roughly ₹400 to ₹650 crore — more than waiting saves on average — "
        f"and a financial hedge protects the price, not the physical molecules needed before the contracting deadline."
    )
    body = (
        "**Can we hedge with call options / a price cap instead of locking in?**\n\n"
        "Yes, under GAIL's board-approved commodity risk policy, but two realities keep today's call intact:\n"
        f"1. **Option cost vs expected saving:** At ~{s['ttf_annual_vol_pct']:.0f}% annualised TTF volatility, buying upside call protection for all 6 cargoes costs roughly **₹400–650 Cr** (indicative estimate) — more than the **₹{s['expected_saving_if_wait_inr_crore']:,.0f} Cr** average saving from waiting.\n"
        "2. **Price vs physical molecules:** A financial option caps price exposure, not delivery risk. We still need a contracted cargo by each month's 45-day deadline because Dahej tanks cannot absorb a missed month.\n\n"
        "Recommended as a follow-up study for Q1/Q2 shoulder-month cargoes."
    )
    return AnswerContract(
        screen_id="q6_montecarlo",
        title="Hedging & Call-Option Sensitivity Check",
        subtitle=f"Why financial options don't replace physical contracting at {s['ttf_annual_vol_pct']:.0f}% volatility",
        spoken_summary=spoken,
        markdown_body=body,
        kpis=[
            KpiTile(label="Indicative Call Premium", value="₹400–650 Cr", delta=f"At ~{s['ttf_annual_vol_pct']:.0f}% TTF vol", tone="warn", source_tag="market"),
            KpiTile(label="Avg Saving from Waiting", value=f"₹{s['expected_saving_if_wait_inr_crore']:,.0f} Cr", delta="Less than option cost", tone="danger", source_tag="joined"),
            KpiTile(label="Physical Delivery", value="Not Covered", delta="Still need cargo by deadline", tone="danger", source_tag="gail"),
        ],
        charts=[ch.strategy_chart(s)],
        sources=[SRC_POLICY, _market_src(c["live"])],
        data_note="Option premium range is an indicative estimate; Black-76 desk pricing required before trade.",
        follow_ups=["Run the full Monte Carlo simulation", "Prepare the approval and stage it in SAP"],
    )


# --------------------------------------------------------------------------- Intent Router

def build_management_report(
    c: Dict[str, Any], persona: PersonaId, qa_log: Optional[List[Dict[str, Any]]] = None
) -> AnswerContract:
    pr = stage_purchase_requisition(c)
    sarimax = run_sarimax_cached(24)
    report = build_and_publish_management_report(c, pr, sarimax, qa_log=qa_log)
    s = c["strategy"]
    spoken = (
        f"I have compiled the complete 8-section executive management report covering the winter supply gap, "
        f"GAIL's internal position, live market economics, 5-year volatility, analyst outlook, "
        f"the 10,000-path Monte Carlo lock-in versus buy-later decision, staged SAP requisition {pr['pr_number']}, "
        f"and HVJ pipeline verification. You can preview, print to PDF, download, or copy the management email summary right from the screen."
    )
    body = (
        f"**Executive Management Report Compiled** (`{report['filename']}`)\n\n"
        f"- **Sections included:** 1. Winter Supply Gap · 2. Internal Position & Deadlines · 3. Live Market & Contracts · 4. 5-Year Volatility · 5. Analyst Consensus · 6. Monte Carlo (Lock In Now vs. Buy Later) · 7. Staged SAP PR `{pr['pr_number']}` · 8. HVJ Pipeline SARIMAX.\n"
        f"- **Recommendation:** {s['recommended_label']} ({pr['cargoes']} cargoes, indicative **₹{pr['total_indicative_inr_crore']:,.0f} Cr**).\n"
        f"- **Distribution:** Click **Preview & Export Report** above to download HTML, Print / Save as PDF, open in GCS, or copy a ready-to-send management email brief."
    )
    return AnswerContract(
        screen_id="management_report",
        title="Executive Management Report Ready to Send",
        subtitle=f"All 8 analysis sections + embedded charts · {report['filename']}",
        spoken_summary=spoken,
        markdown_body=body,
        kpis=[
            KpiTile(label="Sections Compiled", value="8 / 8", delta="Full Q1–Q8 + 8 charts", tone="good", source_tag="joined"),
            KpiTile(label="Recommendation", value=s["recommended_label"].split(":")[0], delta=f"{pr['cargoes']} cargoes", tone="good", source_tag="joined"),
            KpiTile(label="Staged SAP PR", value=pr["pr_number"], delta=f"₹{pr['total_indicative_inr_crore']:,.0f} Cr", tone="neutral", source_tag="gail"),
            KpiTile(label="Cloud Storage", value="Published" if report["published"] else "Local Ready", delta="PDF / HTML / Email", tone="good", source_tag="gail"),
        ],
        charts=[],
        sources=[SRC_BOOK, SRC_GMS, SRC_SAP, SRC_POLICY, _market_src(c["live"]), SRC_ANALYSTS, SRC_SCADA],
        data_note="Ready for Board / Management distribution. Nothing executes in SAP until human sign-off.",
        follow_ups=["Back to Monte Carlo decision", "Review GAIL internal position"],
        extra={
            "pr": pr,
            "memo_url": report["url"],
            "memo_html": report["html"],
            "memo_published": report["published"],
            "report_filename": report["filename"],
            "email_summary": report["email_summary"],
            "is_management_report": True,
        },
    )


def _execute_turn_sync(
    query: str,
    *,
    session_id: str = "default",
    persona: PersonaId = "director_marketing",
    language: str = "en",
    topic: Optional[str] = None,
    history_window_months: Optional[int] = None,
) -> AnswerContract:
    """Synchronous deterministic router (run off the asyncio event loop via asyncio.to_thread)."""
    q = (query or "").strip().lower()
    c = build_context()

    # 1. Explicit structured topic from Gemini Live tool call takes top priority
    if topic:
        t = topic.strip().lower()
        if t == "q1_gap":
            return build_q1_gap(c, persona)
        if t == "q2_position":
            return build_q2_position(c, persona)
        if t == "q3_market":
            return build_q3_market(c, persona)
        if t == "q4_history":
            return build_q4_history(c, persona, window_months=_parse_history_months(q, history_window_months))
        if t == "q5_outlook":
            return build_q5_outlook(c, persona)
        if t == "q6_montecarlo":
            return build_q6_montecarlo(c, persona)
        if t == "q7_approval":
            return build_q7_approval(c, persona)
        if t == "q8_pipeline":
            return build_q8_pipeline(persona)
        if t == "management_report":
            return build_management_report(c, persona)
        if t in ("architecture", "why_gemini"):
            return build_why_gemini(c)

    # 2. Specific intents first (prevent generic words like "trend" or "price" from hijacking)
    if any(k in q for k in ("architecture", "why gemini", "why google", "why not bloomberg", "why not chatgpt", "why do we need")):
        return build_why_gemini(c)
    if any(k in q for k in ("call option", "insurance", "price cap", "why not hedge", "buy options")):
        return build_hedging_qa(c)
    if any(k in q for k in ("management report", "build a report", "build report", "send to management", "send it to management", "send it to the management", "executive report", "compile report", "generate report", "brief management", "full report")):
        return build_management_report(c, persona)
    if any(k in q for k in ("supply gap", "winter gap", "shortfall", "force majeure", "qatar", "kitna gap", "kami")):
        return build_q1_gap(c, persona)
    if any(k in q for k in ("pipeline", "sarimax", "linepack", "line-pack", "chhainsa", "vijaipur", "hvj", "carry")):
        return build_q8_pipeline(persona)
    if any(k in q for k in ("approve", "approval", "stage", "sap order", "purchase req", "memo", "brief the director")):
        return build_q7_approval(c, persona)
    if any(k in q for k in ("monte carlo", "simulat", "lock in", "buy later", "recommend", "wait", "three options", "risk limit", "what should we do", "hedge", "what if")):
        return build_q6_montecarlo(c, persona)
    if any(k in q for k in ("expert", "analyst", "consensus", "forecast", "outlook", "2027")):
        return build_q5_outlook(c, persona)
    # Time-windowed or historical price queries (supports 3M / 6M / 1Y / 2Y / 3Y / 5Y in English & Hinglish)
    if history_window_months or any(
        k in q
        for k in (
            "5 year", "five year", "1 year", "one year", "past year", "last year",
            "2 year", "two year", "3 year", "three year", "6 month", "six month",
            "12 month", "ek saal", "paanch saal", "pichle", "history", "moved", "2022", "volatil", "trend",
        )
    ):
        return build_q4_history(c, persona, window_months=_parse_history_months(q, history_window_months))
    if any(k in q for k in ("costing today", "price", "market", "henry hub", "ttf", "brent", "spot", "us contract", "daam", "bhav")):
        return build_q3_market(c, persona)
    if any(k in q for k in ("position", "inventory", "dahej", "tank", "customer", "commitment", "deadline", "open order", "sap", "how long")):
        return build_q2_position(c, persona)
    return build_q1_gap(c, persona)


async def execute_turn_async(
    query: str,
    *,
    session_id: str = "default",
    persona: PersonaId = "director_marketing",
    language: str = "en",
    topic: Optional[str] = None,
    history_window_months: Optional[int] = None,
) -> AnswerContract:
    """Non-blocking turn dispatcher so WebSocket audio frames are never stalled."""
    return await asyncio.to_thread(
        _execute_turn_sync,
        query,
        session_id=session_id,
        persona=persona,
        language=language,
        topic=topic,
        history_window_months=history_window_months,
    )


async def execute_what_if_async(req: WhatIfRequest) -> AnswerContract:
    def _run() -> AnswerContract:
        c = build_context(
            risk_limit_inr_crore=req.risk_limit_inr_crore,
            budget_usd_mmbtu=req.budget_usd_mmbtu,
            lead_time_days=req.lead_time_days,
            qatar_restart_month=req.qatar_restart_month,
        )
        return build_q6_montecarlo(c, req.persona, is_what_if=True)

    return await asyncio.to_thread(_run)
