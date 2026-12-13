"""Voice UI control action definitions and validation (Yukti pattern)."""

from __future__ import annotations

from typing import Dict, Set

UI_ACTIONS: Dict[str, Set[str]] = {
    "theme": {"light", "dark"},
    "open_screen": {
        "home",
        "q1_gap",
        "q2_position",
        "q3_market",
        "q4_history",
        "q5_outlook",
        "q6_montecarlo",
        "q7_approval",
        "q8_pipeline",
        "why_gemini",
    },
    "what_if": {"open", "close", "reset"},
    "stage_mode": {"on", "off"},
    "language": {"en", "hi", "hi-en"},
    "export": {"memo_preview", "pdf", "gcs_link"},
    "history": {"back", "forward"},
}


def validate_ui_action(action: str, value: str) -> bool:
    """Return True when (action, value) is an allowed UI control command."""
    allowed = UI_ACTIONS.get(action)
    return bool(allowed and value in allowed)
