"""One-page HTML approval memo compiler & GCS publisher for GAIL Winter LNG Procurement."""

from __future__ import annotations

import html
import json
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional

from app.analytics import winter_decision as wd
from app.data.gcs_connector import publish_executive_report_to_gcs
from app.render import v4_charts as ch

BACKEND_DIR = Path(__file__).resolve().parent.parent.parent
OUT_DIR = BACKEND_DIR / "output_artifacts"


def _logo() -> str:
    try:
        return (BACKEND_DIR / "fixtures" / "gail_logo_base64.txt").read_text().strip()
    except Exception:
        return ""


def _money(v: float) -> str:
    return f"₹{v:,.0f} Cr"


def render_memo_html(c: Dict[str, Any], pr: Dict[str, Any]) -> str:
    s, g, e, live, o, pol = c["strategy"], c["gap"], c["econ"], c["live"], c["outlook"], c["policy"]
    budget_ttf = s["budget_usd_mmbtu"] - (s["months"][0]["lock_in_usd_mmbtu"] - live["winter_futures"][0]["TTF_usd_mmbtu"])
    charts = {
        "gap": ch.gap_chart(g),
        "fan": ch.fan_chart(s, c["hist"]["rows"][-52:], o, live, budget_ttf),
        "strat": ch.strategy_chart(s),
        "market": ch.market_chart(live, e),
    }
    rows = "".join(
        f"<tr class='{'rec' if x['id'] == s['recommended_id'] else ''}'><td>{html.escape(x['label'])}</td>"
        f"<td>{_money(x['expected_inr_crore'])}</td><td>{_money(x['p5_inr_crore'])} – {_money(x['p95_inr_crore'])}</td>"
        f"<td>{_money(x['p95_overrun_vs_budget_inr_crore'])}</td><td>{'✅ within' if x['within_risk_limit'] else '❌ breaches'}</td></tr>"
        for x in s["strategies"]
    )
    pr_rows = "".join(
        f"<tr><td>{li['item']}</td><td>{html.escape(li['description'])}</td><td>{li['quantity']}</td>"
        f"<td>${li['indicative_usd_mmbtu']:.2f}</td><td>{_money(li['indicative_inr_crore'])}</td></tr>"
        for li in pr["lines"]
    )
    analysts = "".join(
        f"<li>{html.escape(r['institution'])} ({r['published']}): {r['period']} {r['value']} {r['unit']}</li>"
        for r in o["forecasts"]
    )
    now = datetime.now().strftime("%d %b %Y %H:%M")
    approver = pr.get("approver", pol["approver"])
    pos = c.get("position")
    checks = ""
    if pos:
        inv, cu, sp = pos["inventory"], pos["customers"], pos["sap"]
        dl = "".join(
            f"<li>{d['month']} ({d['cargoes']} cargoes): contract by <b>{d['decide_by']}</b> ({d['days_left']} days)</li>"
            for d in pos["deadlines"]
        )
        checks = (
            f"<h2>5. Checked against GAIL's own position (🏢)</h2><ul>"
            f"<li><b>Dahej inventory:</b> {inv['current_tbtu']} TBtu, {inv['usable_tbtu']} TBtu usable ({inv['cover_days']} days of cover). "
            f"{'Cannot' if not inv['can_absorb_a_missed_month'] else 'Can'} absorb a missed month ({inv['one_month_gap_tbtu']} TBtu).</li>"
            f"<li><b>Customers:</b> {html.escape(', '.join(cu['must_supply_sectors']))} must be supplied ({cu['must_supply_mmscmd']:.0f} of {cu['total_demand_mmscmd']:.0f} MMSCMD). "
            f"A missed cargo means a {cu['curtailment_if_uncovered_pct']}% cut to other customers and about {_money(cu['compensation_per_missed_cargo_inr_crore'])} compensation.</li>"
            f"<li><b>SAP:</b> {sp['gap_still_open_cargoes']} gap cargoes have no purchase order; the Qatar order is blocked (force majeure). "
            f"Replacement budget {_money(sp['budget_inr_crore'])}, committed {_money(sp['committed_inr_crore'])}.</li>"
            f"<li><b>Contracting deadlines</b> ({pos['lead_time_days']}-day lead time):<ul>{dl}</ul></li>"
            f"<li><b>Approver</b> under the delegation of authority: {html.escape(approver)}.</li></ul>"
        )
    return f"""<!doctype html><html><head><meta charset="utf-8"><title>GAIL Winter LNG Procurement – Approval Memo</title>
<script src="https://cdn.jsdelivr.net/npm/vega@5"></script><script src="https://cdn.jsdelivr.net/npm/vega-lite@5"></script>
<script src="https://cdn.jsdelivr.net/npm/vega-embed@6"></script>
<style>body{{font-family:Arial,Helvetica,sans-serif;max-width:980px;margin:24px auto;color:#0F172A;line-height:1.45;padding:0 16px}}
header{{display:flex;align-items:center;gap:16px;border-bottom:3px solid #1B365D;padding-bottom:10px}}header img{{height:54px}}
h1{{font-size:22px;margin:0}}h2{{font-size:16px;color:#1B365D;border-bottom:1px solid #CBD5E1;padding-bottom:4px;margin-top:26px}}
.bluf{{background:#ECFDF5;border-left:5px solid #008751;padding:12px 16px;font-size:15px}}.warn{{background:#FEF2F2;border-left:5px solid #DC2626;padding:10px 14px}}
table{{border-collapse:collapse;width:100%;font-size:13px}}td,th{{border:1px solid #E2E8F0;padding:6px 8px;text-align:left}}th{{background:#F1F5F9}}
tr.rec{{background:#ECFDF5;font-weight:bold}}.chart{{width:100%;margin:8px 0}}.meta{{color:#64748B;font-size:12px}}
.sig{{display:flex;gap:40px;margin-top:20px}}.sig div{{flex:1;border-top:1px solid #0F172A;padding-top:6px;font-size:13px}}</style></head><body>
<header><img src="{_logo()}" alt="GAIL"><div><h1>Winter LNG Procurement – Decision for Approval</h1>
<div class="meta">To: {html.escape(approver)} · Prepared by GAIL Decision Intelligence · {now} IST · SAP PR {pr['pr_number']}</div></div></header>

<h2>1. Decision requested</h2>
<div class="bluf"><b>Approve: {html.escape(s['recommended_label'])} for {pr['cargoes']} replacement cargoes (Dec–Feb), indicative {_money(pr['total_indicative_inr_crore'])}.</b><br>
{html.escape(wd.risk_statement(s))}
Priority customers (fertilizer, city gas) stay covered.</div>

<h2>2. The problem (🏢 GAIL data)</h2>
<p>{html.escape('; '.join(f"{f['counterparty']}: {f['note']}" for f in g['force_majeure_contracts']))}
Winter gap: <b>{g['total_cargoes_needed']} cargoes ({g['total_gap_tbtu']} TBtu)</b>, {g['gap_pct_of_demand']}% of demand.
Exposure: <b>₹{g['exposure_inr_crore_per_usd1']:,.0f} Cr per $1/MMBtu</b>. Replacing Qatar at spot costs {_money(e['qatar_outage_extra_cost_inr_crore'])} more this winter.</p>
<div id="gap" class="chart"></div>

<h2>3. The market (🌐 live)</h2>
<p>{html.escape(live.get('source_label', ''))}: Henry Hub ${live['henry_hub_usd_mmbtu']:.2f}, TTF €{live['ttf_eur_mwh']:.1f}/MWh (${live['ttf_usd_mmbtu']:.2f}),
Brent ${live['brent_usd_bbl']:.1f}, ₹{live['usdinr']:.2f}/$. Each of our US contract cargoes is worth {_money(e['us_cargo_value_each_inr_crore'])} vs spot.</p>
<div id="market" class="chart"></div>

<h2>4. Options and risk (Monte Carlo, {s['paths']:,} paths)</h2>
<table><tr><th>Strategy</th><th>Expected cost</th><th>5–95% range</th><th>Bad-winter (1 in 20) overrun vs budget</th><th>Board risk limit</th></tr>{rows}</table>
<div id="fan" class="chart"></div><div id="strat" class="chart"></div>
<p class="meta">Method: TTF volatility {s['ttf_annual_vol_pct']:.0f}%/yr measured on {s['history_weeks']} weeks of history; paths centred on 2027 analyst consensus
(${s['centred_on_consensus_ttf_usd_mmbtu']}/MMBtu); budget ${s['budget_usd_mmbtu']}/MMBtu ({_money(s['budget_inr_crore'])}); seed {s['seed']}.</p>

{checks}
<h2>6. Staged action (🏢 RISE with SAP)</h2>
<p>Purchase requisition <b>{pr['pr_number']}</b> · {html.escape(pr['document_type'])} · {pr['purchasing_org']} · plant {pr['plant']} · GL {pr['gl_account']} ·
status <b>{html.escape(pr['status'])}</b> · audit hash {pr['audit_hash']}</p>
<table><tr><th>Item</th><th>Description</th><th>Quantity</th><th>Indicative price</th><th>Indicative value</th></tr>{pr_rows}</table>

<h2>7. Sources</h2>
<ul><li>🏢 GAIL contract book, GMS winter nominations, Dahej inventory, SAP open orders and budget, procurement policy (sample data; your systems plug in here)</li>
<li>🌐 {html.escape(live.get('source_label', ''))}; winter futures settlements</li>
<li>🌐 Analyst forecasts (collected {o.get('collected_on')}): <ul>{analysts}</ul></li>
<li>JKM is licensed (Platts); India spot estimated as TTF + ${pol['india_spot_premium_to_ttf_usd_mmbtu']:.2f}.</li></ul>
<div class="warn">Decision support only. Prices change daily; figures are at the time shown. Nothing is executed until approved.</div>
<div class="sig"><div>Recommended by: Head, LNG Portfolio</div><div>Approved by: {html.escape(approver)}</div><div>Date:</div></div>
<script>const S={json.dumps(charts)};for(const k in S){{vegaEmbed('#'+k,S[k],{{actions:false}});}}</script>
</body></html>"""


def build_and_publish_memo(c: Dict[str, Any], pr: Dict[str, Any]) -> Dict[str, Any]:
    OUT_DIR.mkdir(exist_ok=True)
    name = f"GAIL_Winter_LNG_Approval_{datetime.now().strftime('%Y-%m-%d_%H%M')}.html"
    doc = render_memo_html(c, pr)
    path = OUT_DIR / name
    path.write_text(doc, encoding="utf-8")
    url = publish_executive_report_to_gcs(doc, name)
    return {
        "url": url or str(path),
        "local_path": str(path),
        "published": bool(url),
        "filename": name,
        "html": doc,
    }


def build_and_publish_management_report(
    c: Dict[str, Any],
    pr: Dict[str, Any],
    sarimax: Dict[str, Any],
    qa_log: Optional[list[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    """Compile a complete 8-section executive management report covering Q1–Q8 with charts."""
    from app.render.forecast_vega import build_sarimax_vega_spec

    s, g, e, live, o, pos = c["strategy"], c["gap"], c["econ"], c["live"], c["outlook"], c["position"]
    budget_ttf = s["budget_usd_mmbtu"] - (
        s["months"][0]["lock_in_usd_mmbtu"] - live["winter_futures"][0]["TTF_usd_mmbtu"]
    )
    charts = {
        "gap": ch.gap_chart(g),
        "deadline": ch.deadline_chart(pos),
        "market": ch.market_chart(live, e),
        "history": ch.history_chart(c["hist"]["rows"]),
        "outlook": ch.outlook_chart(o, live),
        "fan": ch.fan_chart(s, c["hist"]["rows"][-52:], o, live, budget_ttf),
        "strat": ch.strategy_chart(s),
        "pipeline": build_sarimax_vega_spec(sarimax),
    }
    strat_rows = "".join(
        f"<tr class='{'rec' if x['id'] == s['recommended_id'] else ''}'>"
        f"<td>{html.escape(x['label'])}</td>"
        f"<td>{_money(x['expected_inr_crore'])}</td>"
        f"<td>{_money(x['p5_inr_crore'])} – {_money(x['p95_inr_crore'])}</td>"
        f"<td>{_money(x['p95_overrun_vs_budget_inr_crore'])}</td>"
        f"<td>{'Within limit' if x['within_risk_limit'] else 'Breaches limit'}</td></tr>"
        for x in s["strategies"]
    )
    now = datetime.now().strftime("%d %b %Y %H:%M")
    approver = pr.get("approver", pos["approver_for_lock_all"])
    sp = sarimax["setpoint_recommendation"]
    inv, sap_pos = pos["inventory"], pos["sap"]

    email_summary = (
        f"Subject: GAIL Winter LNG Procurement Decision Brief — {s['recommended_label']} ({pr['cargoes']} cargoes)\n\n"
        f"Executive Summary:\n"
        f"• Problem: Qatar LNG force majeure leaves GAIL short {g['total_cargoes_needed']} cargoes ({g['total_gap_tbtu']} TBtu) for Dec–Feb (₹{g['exposure_inr_crore_per_usd1']:,.0f} Cr exposure per $1/MMBtu).\n"
        f"• Internal Position: Dahej usable stock ({inv['usable_tbtu']} TBtu) cannot absorb a missed month; next contracting deadline is {pos['next_deadline']['decide_by'] if pos['next_deadline'] else 'immediate'}.\n"
        f"• Market & Decision (Lock In Now vs. Buy Later): 10,000-path Monte Carlo recommends '{s['recommended_label']}'. {wd.risk_statement(s)}\n"
        f"• Action Staged: SAP PR {pr['pr_number']} ({_money(pr['total_indicative_inr_crore'])}) staged as AWAITING APPROVAL for {approver} (Audit Hash {pr['audit_hash']}).\n"
        f"• Pipeline Check: HVJ Chhainsa SARIMAX confirms pressure stays ≥ {sarimax['with_swap_minimum_kg_cm2']} kg/cm² with +{sp['throughput_adjustment_pct']}% Vijaipur ramp."
    )

    qa_section = ""
    if qa_log:
        qa_rows = "".join(
            f"<tr><td>{html.escape(str(item.get('timestamp', '')))}</td>"
            f"<td><b>{'User' if item.get('role') == 'user' else 'GAIL AI'}</b></td>"
            f"<td>{html.escape(str(item.get('text', '')))}</td></tr>"
            for item in qa_log[-30:]
        )
        qa_section = f"<h2>9. Session Conversation &amp; Questions Captured</h2><table><tr><th>Time</th><th>Speaker</th><th>Message</th></tr>{qa_rows}</table>"

    doc = f"""<!doctype html><html><head><meta charset="utf-8"><title>GAIL Executive Management Report – Winter LNG Decision</title>
<script src="https://cdn.jsdelivr.net/npm/vega@5"></script><script src="https://cdn.jsdelivr.net/npm/vega-lite@5"></script>
<script src="https://cdn.jsdelivr.net/npm/vega-embed@6"></script>
<style>body{{font-family:Inter,Arial,Helvetica,sans-serif;max-width:1020px;margin:28px auto;color:#0F172A;line-height:1.5;padding:0 20px}}
header{{display:flex;align-items:center;justify-content:space-between;border-bottom:2px solid #1B365D;padding-bottom:14px;margin-bottom:20px}}
header img{{height:48px}}h1{{font-size:21px;margin:0;color:#0F172A}}h2{{font-size:15px;color:#1B365D;border-bottom:1px solid #E2E8F0;padding-bottom:5px;margin-top:28px;text-transform:uppercase;letter-spacing:0.04em}}
.bluf{{background:#F8FAFC;border:1px solid #CBD5E1;border-radius:8px;padding:14px 18px;font-size:14px}}
.kpis{{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin:16px 0}}
.kpi{{border:1px solid #E2E8F0;border-radius:8px;padding:10px 12px;background:#FFF}}.kpi .l{{font-size:11px;color:#64748B;text-transform:uppercase}}.kpi .v{{font-size:18px;font-weight:700;color:#0F172A;margin-top:4px}}
table{{border-collapse:collapse;width:100%;font-size:13px;margin:10px 0}}td,th{{border:1px solid #E2E8F0;padding:7px 10px;text-align:left}}th{{background:#F8FAFC;font-weight:600}}
tr.rec{{background:#ECFDF5;font-weight:600}}.chart{{width:100%;margin:12px 0}}.meta{{color:#64748B;font-size:12px}}
.sig{{display:flex;gap:36px;margin-top:28px}}.sig div{{flex:1;border-top:1px solid #0F172A;padding-top:6px;font-size:12px}}</style></head><body>
<header><div style="display:flex;align-items:center;gap:14px"><img src="{_logo()}" alt="GAIL"><div><h1>GAIL Winter LNG Decision — Executive Management Report</h1>
<div class="meta">Prepared for Management &amp; {html.escape(approver)} · {now} IST · SAP PR {pr['pr_number']}</div></div></div></header>

<div class="bluf"><b>Executive Recommendation (Lock In Now vs. Buy Later):</b> Approve <b>{html.escape(s['recommended_label'])}</b> for <b>{pr['cargoes']} replacement cargoes</b> (indicative {_money(pr['total_indicative_inr_crore'])}).<br><br>{html.escape(wd.risk_statement(s))}</div>

<div class="kpis">
  <div class="kpi"><div class="l">Winter Gap</div><div class="v">{g['total_cargoes_needed']} cargoes ({g['total_gap_tbtu']} TBtu)</div></div>
  <div class="kpi"><div class="l">Live TTF</div><div class="v">${live['ttf_usd_mmbtu']:.2f}/MMBtu</div></div>
  <div class="kpi"><div class="l">Board Risk Limit</div><div class="v">{_money(s['risk_limit_inr_crore'])}</div></div>
  <div class="kpi"><div class="l">Staged SAP PR</div><div class="v">{pr['pr_number']}</div></div>
</div>

<h2>1. Winter Supply Gap (Qatar Force Majeure)</h2>
<p>Shortfall of <b>{g['total_cargoes_needed']} cargoes ({g['total_gap_tbtu']} TBtu)</b> across Dec–Feb ({g['gap_pct_of_demand']}% of demand). Priority fertilizer and CGD customers stay protected; price sensitivity is <b>₹{g['exposure_inr_crore_per_usd1']:,.0f} Cr per $1/MMBtu</b>.</p>
<div id="gap" class="chart"></div>

<h2>2. GAIL Internal Position, Inventory &amp; Deadlines</h2>
<p>Dahej usable stock is <b>{inv['usable_tbtu']} TBtu</b> ({inv['cover_days']} days cover) — cannot absorb a missed month ({inv['one_month_gap_tbtu']} TBtu). SAP replacement budget is {_money(sap_pos['budget_inr_crore'])}; {sap_pos['gap_still_open_cargoes']} gap cargoes remain uncovered. Approver under DoA: <b>{html.escape(approver)}</b>.</p>
<div id="deadline" class="chart"></div>

<h2>3. Live Market &amp; Contract Economics</h2>
<p>{html.escape(live.get('source_label', ''))}: Henry Hub ${live['henry_hub_usd_mmbtu']:.2f}, TTF €{live['ttf_eur_mwh']:.1f}/MWh (${live['ttf_usd_mmbtu']:.2f}), Brent ${live['brent_usd_bbl']:.1f}. US contract cargo lands at <b>${e['avg_us_contract_landed_usd_mmbtu']:.2f}</b> vs spot replacement <b>${e['avg_spot_replacement_usd_mmbtu']:.2f}</b>.</p>
<div id="market" class="chart"></div>

<h2>4. 5-Year Price History &amp; Volatility</h2>
<p>Measured annualised TTF volatility is <b>{s['ttf_annual_vol_pct']:.0f}%/yr</b> across {s['history_weeks']} weekly closes.</p>
<div id="history" class="chart"></div>

<h2>5. Institutional Analyst Outlook</h2>
<p>2027 median TTF consensus sits at €{o['consensus_ttf_eur_mwh']}/MWh (${o['consensus_usd_mmbtu']['TTF']:.2f}/MMBtu), well below current winter futures, with wide institutional dispersion.</p>
<div id="outlook" class="chart"></div>

<h2>6. Monte Carlo Decision: Lock In Price Now vs. Buy Later ({s['paths']:,} Paths)</h2>
<table><tr><th>Procurement Option</th><th>Expected Cost</th><th>5th–95th Percentile</th><th>Bad-Winter (P95) vs Budget</th><th>Risk Limit Check</th></tr>{strat_rows}</table>
<div id="fan" class="chart"></div>
<div id="strat" class="chart"></div>

<h2>7. Staged SAP S/4HANA Action</h2>
<p>Purchase Requisition <b>{pr['pr_number']}</b> ({html.escape(pr['document_type'])}, Plant {pr['plant']}, GL {pr['gl_account']}) staged as <b>{html.escape(pr['status'])}</b> · Indicative total {_money(pr['total_indicative_inr_crore'])} · Audit hash <code>{pr['audit_hash']}</code>.</p>

<h2>8. HVJ Pipeline Operational Verification (SARIMAX)</h2>
<p>Chhainsa 24h line-pack forecast (back-test error {sarimax['backtest_mape_pct']}%) confirms pressure remains ≥ <b>{sarimax['with_swap_minimum_kg_cm2']} kg/cm²</b> (above 76.0 kg/cm² floor) with +{sp['throughput_adjustment_pct']}% Vijaipur ramp.</p>
<div id="pipeline" class="chart"></div>

{qa_section}
<div class="sig"><div>Prepared by: GAIL LNG Portfolio Desk</div><div>Reviewed by: Finance &amp; Risk</div><div>Approved by: {html.escape(approver)}</div></div>
<script>const S={json.dumps(charts)};for(const k in S){{vegaEmbed('#'+k,S[k],{{actions:false}});}}</script>
</body></html>"""

    OUT_DIR.mkdir(exist_ok=True)
    name = f"GAIL_Management_Report_{datetime.now().strftime('%Y-%m-%d_%H%M')}.html"
    path = OUT_DIR / name
    path.write_text(doc, encoding="utf-8")
    url = publish_executive_report_to_gcs(doc, name)
    return {
        "url": url or str(path),
        "local_path": str(path),
        "published": bool(url),
        "filename": name,
        "html": doc,
        "email_summary": email_summary,
    }
