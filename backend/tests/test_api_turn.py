"""Step 2 validation tests: Q1–Q8 turn routing, What-If API, RBAC masking, SAP staging & sign-off."""

import os

os.environ["GAIL_MARKET_OFFLINE"] = "1"

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_scenario_state():
    r = client.get("/api/scenario/state")
    assert r.status_code == 200
    body = r.json()
    assert body["total_cargoes_needed"] == 6
    assert body["recommended_id"] == "LOCK_ALL"


def test_all_eight_story_prompts_route_correctly():
    cases = [
        ("What is the impact of the Qatar force majeure on our winter gas supply?", "q1_gap"),
        ("Check our own position: inventory, customer commitments.", "q2_position"),
        ("What is gas costing today, and what does that mean for our contracts and budget?", "q3_market"),
        ("How have gas prices moved over the last 5 years?", "q4_history"),
        ("What do the experts expect for 2027?", "q5_outlook"),
        ("Run a Monte Carlo simulation of winter prices and recommend a strategy.", "q6_montecarlo"),
        ("Prepare the approval and stage it in SAP.", "q7_approval"),
        ("Can the HVJ pipeline carry the extra Dahej volume?", "q8_pipeline"),
        ("Why do we need Google Cloud for this?", "why_gemini"),
    ]
    for prompt, expected_screen in cases:
        r = client.post("/api/turn", json={"query": prompt})
        assert r.status_code == 200, prompt
        body = r.json()
        assert body["screen_id"] == expected_screen, f"{prompt} -> {body['screen_id']}"
        assert body["spoken_summary"], prompt
        assert body["sources"], prompt


def test_rbac_masks_contract_formulas_for_control_room():
    r = client.post(
        "/api/turn",
        json={"query": "What is gas costing today for our contracts?", "persona": "control_room_engineer"},
    )
    assert r.status_code == 200
    body = r.json()
    assert body["screen_id"] == "q3_market"
    assert "avg_us_contract_landed_usd_mmbtu" in body["rbac_masked_fields"]
    assert "Restricted" in str(body["kpis"])


def test_what_if_endpoint_flips_recommendation():
    r = client.post("/api/what-if", json={"risk_limit_inr_crore": 2500, "budget_usd_mmbtu": 24.0})
    assert r.status_code == 200
    body = r.json()
    assert body["screen_id"] == "q6_montecarlo"
    assert len(body["charts"]) == 2
    assert body["kpis"][0]["value"] != "Lock in 100% now"


def test_approval_stage_and_demo_signoff():
    r = client.post("/api/approval/stage", json={"persona": "director_marketing"})
    assert r.status_code == 200
    body = r.json()
    pr_num = body["extra"]["pr"]["pr_number"]
    assert pr_num.startswith("PR-")
    assert "AWAITING APPROVAL" in body["extra"]["pr"]["status"]
    assert "vegaEmbed" in body["extra"]["memo_html"]

    s = client.post(f"/api/approval/{pr_num}/sign", json={"approver_name": "Director (Marketing)"})
    assert s.status_code == 200
    assert "APPROVED (DEMO)" in s.json()["pr"]["status"]


def test_management_report_endpoint_and_voice_prompt():
    r = client.post("/api/turn", json={"query": "Build a report of this analysis so I can send it to management"})
    assert r.status_code == 200
    body = r.json()
    assert body["screen_id"] == "management_report"
    assert body["extra"]["is_management_report"] is True
    assert "GAIL Executive Management Report" in body["extra"]["memo_html"]
    assert "Lock In Now vs. Buy Later" in body["extra"]["email_summary"]

    r2 = client.post("/api/report/build", json={"persona": "director_marketing"})
    assert r2.status_code == 200
    assert r2.json()["screen_id"] == "management_report"


def test_hinglish_supply_gap_and_dynamic_one_year_history():
    # Regression for real voice transcript: "Supply gap dikhao."
    r_gap = client.post("/api/turn", json={"query": "Supply gap dikhao."})
    assert r_gap.status_code == 200
    assert r_gap.json()["screen_id"] == "q1_gap"

    # Even if rephrased with "trend", supply gap must still win over history
    r_gap2 = client.post("/api/turn", json={"query": "Show winter supply gap trend"})
    assert r_gap2.status_code == 200
    assert r_gap2.json()["screen_id"] == "q1_gap"

    # Regression for real voice transcript: "Okay, just show me the price for the past one year."
    r_1y = client.post("/api/turn", json={"query": "Okay, just show me the price for the past one year."})
    assert r_1y.status_code == 200
    body = r_1y.json()
    assert body["screen_id"] == "q4_history"
    assert "1-Year" in body["title"]
    assert "52 weeks" in body["subtitle"]
    assert "past 1 year" in body["spoken_summary"]
