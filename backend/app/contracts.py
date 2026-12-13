"""Typed API & WebSocket contracts shared between backend and frontend canvas."""

from __future__ import annotations

from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, Field

PersonaId = Literal["director_marketing", "lng_portfolio_head", "control_room_engineer"]
LanguageCode = Literal["en", "hi", "hi-en"]


class KpiTile(BaseModel):
    label: str
    value: str
    delta: Optional[str] = None
    tone: Literal["neutral", "good", "warn", "danger"] = "neutral"
    source_tag: Literal["gail", "market", "joined"] = "joined"


class AnswerContract(BaseModel):
    """Canonical payload pushed over /ws/live and returned by /api/turn and /api/what-if."""

    screen_id: str = Field(..., description="q1_gap | q2_position | q3_market | q4_history | q5_outlook | q6_montecarlo | q7_approval | q8_pipeline")
    title: str
    subtitle: str = ""
    spoken_summary: str = Field(..., description="1-3 concise sentences for Gemini Live voice to speak aloud")
    markdown_body: str = ""
    kpis: List[KpiTile] = Field(default_factory=list)
    charts: List[Dict[str, Any]] = Field(default_factory=list, description="Vega-Lite v5 specs")
    sources: List[str] = Field(default_factory=list)
    data_note: str = "GAIL figures are sample data; your systems plug in here."
    follow_ups: List[str] = Field(default_factory=list)
    rbac_masked_fields: List[str] = Field(default_factory=list)
    extra: Dict[str, Any] = Field(default_factory=dict)


class TurnRequest(BaseModel):
    query: str
    session_id: str = "default"
    persona: PersonaId = "director_marketing"
    language: LanguageCode = "en"


class WhatIfRequest(BaseModel):
    risk_limit_inr_crore: Optional[float] = Field(None, ge=100, le=5000)
    budget_usd_mmbtu: Optional[float] = Field(None, ge=10.0, le=40.0)
    lead_time_days: Optional[int] = Field(None, ge=7, le=90)
    qatar_restart_month: Optional[Literal["none", "2027-01", "2027-02"]] = "none"
    persona: PersonaId = "director_marketing"
