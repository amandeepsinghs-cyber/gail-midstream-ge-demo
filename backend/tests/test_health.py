"""Baseline smoke tests for the GAIL Cloud Run skeleton."""

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_health():
    res = client.get("/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    assert body["gcs_bucket"] == "gail-midstream-ge-demo-datalake"


def test_turn_skeleton():
    res = client.post("/api/turn", json={"query": "What is the impact of Qatar force majeure?"})
    assert res.status_code == 200
    body = res.json()
    assert body["screen_id"] == "q1_gap"
    assert body["spoken_summary"]
