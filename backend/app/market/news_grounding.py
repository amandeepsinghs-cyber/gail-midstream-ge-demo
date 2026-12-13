"""Live news grounding for Qatar LNG force majeure via Vertex AI Gemini + Google Search.

Cached in-process for 15 minutes; gracefully falls back to a clearly labelled offline summary
if GAIL_MARKET_OFFLINE=1 or Vertex AI credentials are unavailable.
"""

from __future__ import annotations

import logging
import os
import threading
import time
from typing import Any, Dict, List

from app.config import GCP_PROJECT

logger = logging.getLogger("gail.news_grounding")

NEWS_TTL_S = 15 * 60
_lock = threading.Lock()
_cache: Dict[str, Any] = {}

OFFLINE_FALLBACK = {
    "source_mode": "fallback",
    "headline": "QatarEnergy force majeure remains active on Ras Laffan LNG cargoes affecting winter deliveries.",
    "bullets": [
        "QatarEnergy force majeure notice impacts long-term winter DES Dahej deliveries (LT-QATAR-01).",
        "Global LNG benchmarks (TTF / Asian spot) reflect tight winter cargo availability.",
    ],
    "source_label": "🌐 News grounding (offline fallback)",
}


def fetch_qatar_lng_news() -> Dict[str, Any]:
    """Fetch 2-3 dated bullets on latest Qatar LNG force majeure status using Google Search grounding."""
    now = time.time()
    with _lock:
        if _cache.get("ts") and now - _cache["ts"] < NEWS_TTL_S:
            return _cache["data"]

    if os.getenv("GAIL_MARKET_OFFLINE", "0") == "1":
        return dict(OFFLINE_FALLBACK)

    try:
        from google import genai
        from google.genai import types

        client = genai.Client(vertexai=True, project=GCP_PROJECT, location="us-central1")
        prompt = (
            "Search for the latest verified news on Qatar LNG / QatarEnergy / Ras Laffan force majeure "
            "and LNG supply to India. Return at most 3 short bullet points, newest first, each with date and "
            "reputable source name (Reuters, Bloomberg, FT, or QatarEnergy). Plain text bullets only."
        )
        resp = client.models.generate_content(
            model=os.getenv("GAIL_NEWS_MODEL", "gemini-2.5-flash"),
            contents=prompt,
            config=types.GenerateContentConfig(
                tools=[types.Tool(google_search=types.GoogleSearch())],
                max_output_tokens=300,
                temperature=0.1,
            ),
        )
        text = (resp.text or "").strip()
        bullets: List[str] = [
            line.lstrip("-•* ").strip()
            for line in text.splitlines()
            if line.strip() and not line.strip().lower().startswith("here ")
        ][:3]
        if not bullets:
            raise ValueError("empty news response")
        data = {
            "source_mode": "live",
            "headline": bullets[0],
            "bullets": bullets,
            "source_label": "🌐 Live News · Google Search Grounding",
        }
        with _lock:
            _cache["ts"] = now
            _cache["data"] = data
        return data
    except Exception as e:
        logger.info("Live news grounding unavailable, using fallback: %s", e)
        return dict(OFFLINE_FALLBACK)
