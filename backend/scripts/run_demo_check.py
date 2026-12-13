"""End-to-end local demo rehearsal script for GAIL Cloud Run + Voice app.

Runs the full DEMO_SCRIPT.md sequence against a live local server (default http://127.0.0.1:8085):
  - GET /health & GET /api/scenario/state
  - Q1–Q7 core Winter Call prompts + Q8 HVJ Pipeline + Why Google Cloud + Hedging Q&A
  - RBAC Persona check (control_room_engineer masks contract formulas)
  - What-If War-Room live sensitivity (risk limit ₹800 Cr -> ₹2,500 Cr flips recommendation)
  - SAP Approval staging + HTML memo + Demo sign-off
  - WebSocket /ws/live handshake & round-trip
"""

from __future__ import annotations

import asyncio
import json
import os
import sys
import time
from typing import List, Tuple

import httpx
import websockets

BASE_URL = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8085"

DEMO_PROMPTS: List[Tuple[str, str, str]] = [
    ("Q1", "q1_gap", "What is the impact of the Qatar force majeure on our winter gas supply?"),
    ("Q2", "q2_position", "Check our own position: inventory, customer commitments."),
    ("Q3", "q3_market", "What is gas costing today, and what does that mean for our contracts and our budget?"),
    ("Q4", "q4_history", "How have gas prices moved over the last 5 years, and what drove them?"),
    ("Q5", "q5_outlook", "What do the experts expect?"),
    ("Q6", "q6_montecarlo", "Run a Monte Carlo simulation of winter prices and test three options against our risk limit and deadlines: lock in now, lock in half, or wait. What do you recommend?"),
    ("Q7", "q7_approval", "Prepare the approval and stage it in SAP."),
    ("Q8", "q8_pipeline", "Can the pipeline take the volumes?"),
    ("WHY", "why_gemini", "Why do we need Gemini Enterprise for this?"),
    ("HEDGE", "q6_montecarlo", "Why not hedge with call options or a price cap?"),
]


async def test_ws(ws_url: str, headers: dict) -> None:
    t0 = time.perf_counter()
    async with websockets.connect(ws_url, additional_headers=headers) as ws:
        status = json.loads(await ws.recv())
        assert status["type"] == "connection_status" and status["ready"], status
        mode = "LIVE AUDIO" if not status.get("degraded") else f"DEGRADED TEXT ({status.get('reason')})"
        print(f"  [WS]  Connected -> {mode} | model={status.get('model')} voice={status.get('voice')}")
        await ws.send(json.dumps({"type": "text", "text": "What is the impact of the Qatar force majeure?"}))
        seen = []
        audio_chunks = 0
        for _ in range(500):
            raw = await asyncio.wait_for(ws.recv(), timeout=25.0)
            ev = json.loads(raw)
            etype = ev["type"]
            if etype == "audio_chunk":
                audio_chunks += 1
            else:
                seen.append(etype)
            if etype == "turn_complete":
                break
        assert "contract" in seen or "agent_transcript" in seen or audio_chunks > 0, f"Unexpected WS events: {seen}"
        print(f"  [WS]  Round-trip OK in {(time.perf_counter()-t0)*1000:.0f} ms | audio_chunks={audio_chunks} | events={seen[:10]}")


def main() -> None:
    print(f"=== GAIL Cloud Run Local Demo Check: {BASE_URL} ===")
    token = os.getenv("AUTH_TOKEN", "").strip()
    headers = {"Authorization": f"Bearer {token}"} if token else {}
    with httpx.Client(base_url=BASE_URL, headers=headers, timeout=30.0) as client:
        # 1. Health & Scenario State
        h = client.get("/health").json()
        st = client.get("/api/scenario/state").json()
        print(f"[HEALTH] status={h['status']} | ref_date={h['reference_date']} | bucket={h['gcs_bucket']}")
        print(
            f"[STATE]  market_mode={st['market_source_mode']} ({st['market_source_label']}) | "
            f"gap={st['total_cargoes_needed']} cargoes | rec={st['recommended_id']} | approver={st['approver']}"
        )

        # 2. Q1–Q8 + Why + Hedging
        staged_pr = None
        for qid, expected_screen, prompt in DEMO_PROMPTS:
            t0 = time.perf_counter()
            r = client.post("/api/turn", json={"query": prompt, "persona": "director_marketing"})
            assert r.status_code == 200, f"{qid} HTTP {r.status_code}: {r.text}"
            body = r.json()
            ms = int((time.perf_counter() - t0) * 1000)
            assert body["screen_id"] == expected_screen, f"{qid}: expected {expected_screen}, got {body['screen_id']}"
            assert body["spoken_summary"], f"{qid}: empty spoken_summary"
            assert body["sources"], f"{qid}: empty sources"
            if qid == "Q7":
                staged_pr = body["extra"]["pr"]["pr_number"]
                assert "vegaEmbed" in body["extra"]["memo_html"]
                print(f"        memo_published={body['extra'].get('memo_published')} | url={body['extra'].get('memo_url')}")
            if qid == "Q1":
                news = body.get("extra", {}).get("news", {})
                print(f"        news_mode={news.get('source_mode')} | {news.get('headline', '')[:90]}")
            print(
                f"  [{qid:5s}] OK ({ms:4d} ms) | screen={body['screen_id']:13s} | "
                f"kpis={len(body['kpis'])} charts={len(body['charts'])} | {body['spoken_summary'][:95]}..."
            )

        # 3. RBAC Check
        r_rbac = client.post(
            "/api/turn",
            json={"query": "What is gas costing today for our contracts?", "persona": "control_room_engineer"},
        ).json()
        assert "avg_us_contract_landed_usd_mmbtu" in r_rbac["rbac_masked_fields"]
        print(f"  [RBAC ] OK | masked={r_rbac['rbac_masked_fields']}")

        # 4. What-If Live Flip Check
        r_wi = client.post(
            "/api/what-if",
            json={"risk_limit_inr_crore": 2500, "budget_usd_mmbtu": 24.0, "qatar_restart_month": "none"},
        ).json()
        assert r_wi["kpis"][0]["value"] != "Lock in 100% now"
        print(f"  [WH-IF] OK | ₹2,500 Cr limit -> recommendation flipped to: {r_wi['kpis'][0]['value']}")

        # 5. SAP Demo Sign-Off Check
        assert staged_pr is not None
        r_sign = client.post(f"/api/approval/{staged_pr}/sign", json={"approver_name": "Director (Marketing)"}).json()
        assert "APPROVED (DEMO)" in r_sign["pr"]["status"]
        print(f"  [SIGN ] OK | {staged_pr} -> {r_sign['pr']['status']}")

    # 6. WebSocket /ws/live Check
    ws_url = BASE_URL.replace("http://", "ws://").replace("https://", "wss://") + "/ws/live?session_id=demo-check&persona=director_marketing&language=en"
    asyncio.run(test_ws(ws_url, headers))
    print("\nALL DEMO CHECKS PASSED ✅")


if __name__ == "__main__":
    main()
