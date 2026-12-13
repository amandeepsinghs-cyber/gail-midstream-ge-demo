"""Step 5 validation tests: /ws/live WebSocket handshake, tool events, AnswerContract, interrupt."""

import os

os.environ["GAIL_MARKET_OFFLINE"] = "1"
os.environ["GAIL_VOICE_OFFLINE"] = "1"

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_ws_live_text_roundtrip_and_interrupt():
    with client.websocket_connect("/ws/live?session_id=test-ws&persona=director_marketing&language=en") as ws:
        status = ws.receive_json()
        assert status["type"] == "connection_status"
        assert status["ready"] is True

        ws.send_json({"type": "text", "text": "Run a Monte Carlo simulation of winter prices"})
        events = []
        for _ in range(6):
            ev = ws.receive_json()
            events.append(ev)
            if ev["type"] == "turn_complete":
                break

        types_seen = [e["type"] for e in events]
        assert "tool_call_start" in types_seen
        assert "tool_call_done" in types_seen
        assert "contract" in types_seen
        assert "agent_transcript" in types_seen
        assert "turn_complete" in types_seen

        contract_ev = next(e for e in events if e["type"] == "contract")
        assert contract_ev["payload"]["screen_id"] == "q6_montecarlo"

        ws.send_json({"type": "interrupt"})
        intr = ws.receive_json()
        assert intr["type"] == "interrupted"
