"""FastAPI entrypoint for GAIL Gas Supply Decision Intelligence (Cloud Run)."""

from __future__ import annotations

import contextlib
import threading
from pathlib import Path
from typing import Optional

from fastapi import FastAPI, HTTPException, Query, WebSocket
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from app.config import (
    ALLOW_ORIGINS,
    DEFAULT_LIVE_MODEL,
    GCS_DATALAKE_BUCKET,
    GCP_PROJECT,
    get_reference_date,
)
from app.contracts import AnswerContract, PersonaId, TurnRequest, WhatIfRequest
from app.live_session import handle_live_websocket
from app.turn_runner import (
    build_context,
    build_management_report,
    build_q7_approval,
    execute_turn_async,
    execute_what_if_async,
    sign_purchase_requisition,
    warm_caches,
)


@contextlib.asynccontextmanager
async def lifespan(_app: FastAPI):
    # Pre-warm Yahoo market feed, GCS data lake, Monte Carlo, news, and SARIMAX off the main thread
    threading.Thread(target=warm_caches, daemon=True).start()
    yield


app = FastAPI(
    title="GAIL Gas Supply Decision Intelligence",
    description="Cloud Run + Gemini Live voice executive decision app for GAIL (India) Limited.",
    version="0.3.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOW_ORIGINS or ["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class SignApprovalRequest(BaseModel):
    approver_name: str = "Director (Marketing)"


class StageApprovalRequest(BaseModel):
    persona: PersonaId = "director_marketing"
    risk_limit_inr_crore: Optional[float] = None
    budget_usd_mmbtu: Optional[float] = None
    lead_time_days: Optional[int] = None
    qatar_restart_month: Optional[str] = None
    qa_log: Optional[list[dict]] = None


@app.get("/health")
def health() -> dict:
    return {
        "status": "ok",
        "service": "gail-decision-intelligence",
        "gcp_project": GCP_PROJECT,
        "gcs_bucket": GCS_DATALAKE_BUCKET,
        "live_model": DEFAULT_LIVE_MODEL,
        "reference_date": get_reference_date().isoformat(),
    }


@app.get("/api/scenario/state")
def scenario_state() -> dict:
    c = build_context()
    return {
        "reference_date": get_reference_date().isoformat(),
        "market_source_mode": c["live"].get("source_mode"),
        "market_source_label": c["live"].get("source_label"),
        "total_cargoes_needed": c["gap"]["total_cargoes_needed"],
        "recommended_id": c["strategy"]["recommended_id"],
        "recommended_label": c["strategy"]["recommended_label"],
        "risk_limit_inr_crore": c["strategy"]["risk_limit_inr_crore"],
        "budget_usd_mmbtu": c["strategy"]["budget_usd_mmbtu"],
        "lead_time_days": c["strategy"]["lead_time_days"],
        "approver": c["position"]["approver_for_lock_all"],
    }


@app.post("/api/turn", response_model=AnswerContract)
async def api_turn(req: TurnRequest) -> AnswerContract:
    return await execute_turn_async(
        req.query,
        session_id=req.session_id,
        persona=req.persona,
        language=req.language,
    )


@app.post("/api/what-if", response_model=AnswerContract)
async def api_what_if(req: WhatIfRequest) -> AnswerContract:
    return await execute_what_if_async(req)


@app.post("/api/approval/stage", response_model=AnswerContract)
async def api_approval_stage(req: StageApprovalRequest) -> AnswerContract:
    c = build_context(
        risk_limit_inr_crore=req.risk_limit_inr_crore,
        budget_usd_mmbtu=req.budget_usd_mmbtu,
        lead_time_days=req.lead_time_days,
        qatar_restart_month=req.qatar_restart_month,
    )
    return build_q7_approval(c, req.persona)


@app.post("/api/report/build", response_model=AnswerContract)
async def api_report_build(req: StageApprovalRequest) -> AnswerContract:
    c = build_context(
        risk_limit_inr_crore=req.risk_limit_inr_crore,
        budget_usd_mmbtu=req.budget_usd_mmbtu,
        lead_time_days=req.lead_time_days,
        qatar_restart_month=req.qatar_restart_month,
    )
    return build_management_report(c, req.persona, qa_log=req.qa_log)


@app.post("/api/approval/{pr_number}/sign")
async def api_approval_sign(pr_number: str, req: SignApprovalRequest) -> dict:
    updated = sign_purchase_requisition(pr_number, req.approver_name)
    if not updated:
        raise HTTPException(status_code=404, detail=f"Purchase requisition {pr_number} not found")
    return {"ok": True, "pr": updated}


@app.websocket("/ws/live")
async def ws_live(
    websocket: WebSocket,
    session_id: str = Query(default="default"),
    persona: PersonaId = Query(default="director_marketing"),
    language: str = Query(default="en"),
) -> None:
    await handle_live_websocket(
        websocket, session_id=session_id, persona=persona, language=language
    )


# Serve built React SPA in Cloud Run container (/app/static)
STATIC_DIR = Path(__file__).resolve().parent.parent / "static"
if STATIC_DIR.exists():
    assets_dir = STATIC_DIR / "assets"
    if assets_dir.exists():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")

    @app.get("/{full_path:path}")
    def serve_spa(full_path: str):
        candidate = STATIC_DIR / full_path
        if candidate.is_file():
            return FileResponse(str(candidate))
        return FileResponse(str(STATIC_DIR / "index.html"))
