"""Runtime configuration for GAIL Gas Supply Decision Intelligence."""

from __future__ import annotations

import os
from datetime import date
from typing import Optional

GCP_PROJECT = os.getenv("GCP_PROJECT", "og-agentic-ecosystem")
GCS_DATALAKE_BUCKET = os.getenv("GCS_DATALAKE_BUCKET", "gail-midstream-ge-demo-datalake")
VERTEX_LIVE_LOCATION = os.getenv("VERTEX_LIVE_LOCATION", "us-central1")

# Gemini Live native audio configuration (Yukti pattern)
DEFAULT_LIVE_MODEL = os.getenv("GEMINI_LIVE_MODEL", "gemini-live-2.5-flash-native-audio")
FALLBACK_LIVE_MODEL = os.getenv("GEMINI_LIVE_FALLBACK_MODEL", "gemini-live-2.5-flash-preview-native-audio")
DEFAULT_VOICE = os.getenv("GEMINI_LIVE_VOICE", "Leda")

# Calendar-safe demo reference date (fixes December winter_months KeyError & expired deadlines).
# Set DEMO_AS_OF_DATE="" to use real calendar today.
DEMO_AS_OF_DATE_STR = os.getenv("DEMO_AS_OF_DATE", "2026-09-24")


def get_reference_date() -> date:
    """Return the active reference date for contracting deadlines and futures alignment."""
    if DEMO_AS_OF_DATE_STR:
        try:
            return date.fromisoformat(DEMO_AS_OF_DATE_STR)
        except ValueError:
            pass
    return date.today()


GAIL_MARKET_OFFLINE = os.getenv("GAIL_MARKET_OFFLINE", "0") == "1"
ALLOW_ORIGINS: Optional[list[str]] = (
    [o.strip() for o in os.getenv("ALLOW_ORIGINS", "").split(",") if o.strip()] or None
)
