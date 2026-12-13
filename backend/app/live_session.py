"""Bidirectional Gemini Live WebSocket Session Manager for GAIL (Yukti IOCL pattern).

Connects directly to Vertex AI `client.aio.live.connect(model=..., config=LiveConnectConfig)` with:
- SessionResumptionConfig + ContextWindowCompressionConfig(sliding_window=SlidingWindow())
- Two voice tools:
    1. `ask_gail(query)`: runs deterministic GAIL engine, immediately pushes `AnswerContract`
       over WebSocket so the canvas updates right away, and returns concise `spoken_summary`.
    2. `ui_control(action, value)`: controls theme, screen jump, What-If drawer, Stage Mode,
       language, memo export, and history navigation by voice.
- Swallows empty post-tool `turn_complete` so spoken answers are never cut off.
- Gracefully degrades to deterministic text-only mode if Vertex Live is unreachable/offline.
"""

from __future__ import annotations

import asyncio
import base64
import contextlib
import logging
import os
import time
from typing import Any, Dict, List, Optional

from fastapi import WebSocket, WebSocketDisconnect
from google import genai
from google.genai import types

from app.config import (
    DEFAULT_LIVE_MODEL,
    DEFAULT_VOICE,
    FALLBACK_LIVE_LOCATION,
    FALLBACK_LIVE_MODEL,
    GAIL_MARKET_OFFLINE,
    GCP_PROJECT,
    VERTEX_LIVE_LOCATION,
)
from app.contracts import PersonaId
from app.turn_runner import execute_turn_async
from app.ui_control import validate_ui_action

logger = logging.getLogger("gail.live_session")

MAX_CONSECUTIVE_FAILURES = 2

GAIL_LIVE_SYSTEM_PROMPT = """You are the GAIL (India) Limited Gas Supply Decision Intelligence voice advisor.
You speak directly to GAIL's Director (Marketing), Head of LNG Portfolio, and Pipeline Operations leaders
with crisp, warm Indian boardroom authority.

MANDATORY RULES:
1. For EVERY data, market, supply gap, Dahej inventory, SAP, Monte Carlo, What-If, approval, or HVJ pipeline question,
   ALWAYS call `ask_gail(query=...)` with the user's question. Never invent or recompute numbers.
2. When `ask_gail` returns `spoken_summary`, speak it naturally in 1 to 3 concise sentences using Indian numbering (lakh, crore).
   Never read raw JSON, field names, or URLs aloud.
3. For screen/platform commands (dark/light mode, open What-If drawer, Stage Mode, switch language, open memo preview,
   go back/forward, jump to Q1–Q8), call `ui_control(action, value)` and confirm in one short sentence.
4. RBAC (R-ROLE): Never change or escalate the user's access role by voice. If asked ("make me Director"), politely
   explain that access levels are enforced by sign-in and cannot be changed in conversation.
5. BILINGUAL FLUENCY (en-IN / hi-IN):
   - Speak with a natural, educated Indian English or Hindi/Hinglish accent.
   - Pronounce GAIL terms authentically: GAIL, Dahej, Chhainsa, Vijaipur, HVJ, Ras Laffan, TTF, Henry Hub, MMBtu, MMSCMD, Crore.
   - Strictly limit languages to Indian English, Hindi, and Hinglish. Never reply in any other language.
"""


def build_gail_live_tools() -> List[types.Tool]:
    ask_gail_decl = types.FunctionDeclaration(
        name="ask_gail",
        description=(
            "Run any GAIL winter LNG supply gap, Dahej inventory, SAP open orders, live Henry Hub/TTF/Brent market, "
            "5-year price history, analyst consensus, 10,000-path Monte Carlo lock-in-now vs buy-later decision, "
            "What-If sensitivity, approval memo & SAP PR staging, full executive management report generation, "
            "or HVJ pipeline SARIMAX question. Updates the screen canvas immediately and returns the verified spoken_summary."
        ),
        parameters=types.Schema(
            type="OBJECT",
            properties={
                "query": types.Schema(
                    type="STRING",
                    description="The user's exact question or follow-up instruction in full.",
                ),
                "topic": types.Schema(
                    type="STRING",
                    description=(
                        "Optional exact screen topic when clear: 'q1_gap' (winter supply gap / Qatar FM), "
                        "'q2_position' (Dahej inventory / SAP orders / deadlines), 'q3_market' (live gas prices / contracts), "
                        "'q4_history' (historical gas prices for 6m/1y/2y/3y/5y), 'q5_outlook' (analyst forecasts), "
                        "'q6_montecarlo' (Monte Carlo lock-in now vs buy later), 'q7_approval' (approval memo & SAP PR), "
                        "'q8_pipeline' (HVJ SARIMAX pipeline check), 'management_report' (full 8-section management report), "
                        "or 'architecture' (Google Cloud architecture)."
                    ),
                ),
                "history_window_months": types.Schema(
                    type="INTEGER",
                    description="For price history queries, the requested lookback window in months (e.g. 6, 12 for 1 year, 24, 36, 60 for 5 years).",
                ),
            },
            required=["query"],
        ),
    )

    ui_control_decl = types.FunctionDeclaration(
        name="ui_control",
        description=(
            "Control the GAIL Decision Intelligence screen by voice: theme (light/dark), "
            "open_screen (home, q1_gap, q2_position, q3_market, q4_history, q5_outlook, q6_montecarlo, "
            "q7_approval, q8_pipeline, why_gemini), what_if (open, close, reset), stage_mode (on, off), "
            "language (en, hi, hi-en), export (memo_preview, pdf, gcs_link), or history (back, forward)."
        ),
        parameters=types.Schema(
            type="OBJECT",
            properties={
                "action": types.Schema(type="STRING", description="Action category"),
                "value": types.Schema(type="STRING", description="Target value"),
            },
            required=["action", "value"],
        ),
    )
    return [types.Tool(function_declarations=[ask_gail_decl, ui_control_decl])]


class GailLiveSessionManager:
    def __init__(
        self,
        websocket: WebSocket,
        *,
        session_id: str,
        persona: PersonaId = "director_marketing",
        language: str = "en",
        voice: str = DEFAULT_VOICE,
    ):
        self.ws = websocket
        self.session_id = session_id
        self.persona: PersonaId = persona
        self.language = language
        self.voice = voice
        self.model_name = DEFAULT_LIVE_MODEL
        self.active = True
        self._suppress_audio = False
        self._handle: Optional[str] = None
        self._inbound: asyncio.Queue = asyncio.Queue()

    async def send_json(self, payload: Dict[str, Any]) -> bool:
        try:
            await self.ws.send_json(payload)
            return True
        except Exception:
            return False

    def _build_live_config(self) -> types.LiveConnectConfig:
        lang_code = "hi-IN" if self.language == "hi" else "en-IN"
        sys_text = (
            f"{GAIL_LIVE_SYSTEM_PROMPT}\n\n"
            f"Active persona: {self.persona}. Preferred language: {self.language} (speech locale: {lang_code})."
        )
        return types.LiveConnectConfig(
            response_modalities=[types.Modality.AUDIO],
            output_audio_transcription=types.AudioTranscriptionConfig(),
            input_audio_transcription=types.AudioTranscriptionConfig(),
            system_instruction=types.Content(parts=[types.Part.from_text(text=sys_text)]),
            tools=build_gail_live_tools(),
            speech_config=types.SpeechConfig(
                language_code=lang_code,
                voice_config=types.VoiceConfig(
                    prebuilt_voice_config=types.PrebuiltVoiceConfig(voice_name=self.voice)
                ),
            ),
            session_resumption=types.SessionResumptionConfig(handle=self._handle),
            realtime_input_config=types.RealtimeInputConfig(
                automatic_activity_detection=types.AutomaticActivityDetection(
                    start_of_speech_sensitivity=types.StartSensitivity.START_SENSITIVITY_LOW,
                    silence_duration_ms=int(os.getenv("GAIL_VAD_SILENCE_MS", "700")),
                    prefix_padding_ms=200,
                )
            ),
            context_window_compression=types.ContextWindowCompressionConfig(
                sliding_window=types.SlidingWindow()
            ),
        )

    async def _browser_reader(self) -> None:
        try:
            while self.active:
                msg = await self.ws.receive_json()
                await self._inbound.put(msg)
        except WebSocketDisconnect:
            self.active = False
            await self._inbound.put(None)
        except Exception:
            self.active = False
            await self._inbound.put(None)

    async def _execute_tool(self, name: str, args: Dict[str, Any]) -> Dict[str, Any]:
        t0 = time.perf_counter()
        await self.send_json({"type": "tool_call_start", "name": name, "args": args})
        if name == "ask_gail":
            query = str(args.get("query") or "")
            topic = str(args["topic"]) if args.get("topic") else None
            raw_months = args.get("history_window_months")
            history_months = int(raw_months) if raw_months is not None else None
            contract = await execute_turn_async(
                query,
                session_id=self.session_id,
                persona=self.persona,
                language=self.language,
                topic=topic,
                history_window_months=history_months,
            )
            ms = int((time.perf_counter() - t0) * 1000)
            logger.info(
                "[%s] ask_gail query=%r topic=%r months=%r -> %s (%d ms)",
                self.session_id,
                query,
                topic,
                history_months,
                contract.screen_id,
                ms,
            )
            await self.send_json({"type": "tool_call_done", "name": name, "latency_ms": ms})
            await self.send_json({"type": "contract", "payload": contract.model_dump()})
            return {"spoken_summary": contract.spoken_summary, "screen_id": contract.screen_id}

        if name == "ui_control":
            action = str(args.get("action") or "")
            value = str(args.get("value") or "")
            if validate_ui_action(action, value):
                await self.send_json({"type": "ui_action", "action": action, "value": value})
                ms = int((time.perf_counter() - t0) * 1000)
                await self.send_json({"type": "tool_call_done", "name": name, "latency_ms": ms})
                return {"ok": True, "message": f"Executed {action}={value}"}
            await self.send_json({"type": "tool_call_done", "name": name, "latency_ms": 0})
            return {"ok": False, "message": f"Unsupported UI control {action}={value}"}

        return {"ok": False, "message": f"Unknown tool {name}"}

    async def _run_fallback_loop(self, reason: str) -> None:
        await self.send_json(
            {
                "type": "connection_status",
                "ready": True,
                "degraded": True,
                "reason": reason,
                "session_id": self.session_id,
                "model": self.model_name,
                "voice": self.voice,
                "persona": self.persona,
                "language": self.language,
            }
        )
        while self.active:
            msg = await self._inbound.get()
            if msg is None:
                return
            mtype = msg.get("type")
            if mtype == "config":
                if msg.get("language"):
                    self.language = str(msg["language"])
            elif mtype == "text" and msg.get("text"):
                res = await self._execute_tool("ask_gail", {"query": msg["text"]})
                await self.send_json(
                    {"type": "agent_transcript", "text": res["spoken_summary"], "is_final": True}
                )
                await self.send_json({"type": "turn_complete"})
            elif mtype == "interrupt":
                await self.send_json({"type": "interrupted"})

    async def _run_live_stream(self, session: Any) -> str:
        saw_tool_call = False

        async def pump_browser_to_live() -> None:
            while self.active:
                msg = await self._inbound.get()
                if msg is None:
                    return
                mtype = msg.get("type")
                if mtype == "audio" and msg.get("data"):
                    pcm = base64.b64decode(msg["data"])
                    await session.send_realtime_input(
                        audio=types.Blob(data=pcm, mime_type="audio/pcm;rate=16000")
                    )
                elif mtype == "text" and msg.get("text"):
                    self._suppress_audio = False
                    await session.send_client_content(
                        turns=types.Content(
                            role="user", parts=[types.Part.from_text(text=str(msg["text"]))]
                        ),
                        turn_complete=True,
                    )
                elif mtype == "interrupt":
                    self._suppress_audio = True
                    await self.send_json({"type": "interrupted"})

        async def pump_live_to_browser() -> None:
            nonlocal saw_tool_call
            while self.active:
                got_any = False
                async for resp in session.receive():
                    got_any = True
                    if not self.active:
                        return
                    if resp.session_resumption_update and resp.session_resumption_update.new_handle:
                        self._handle = resp.session_resumption_update.new_handle

                    sc = resp.server_content
                    if sc:
                        if sc.interrupted:
                            self._suppress_audio = False
                            await self.send_json({"type": "interrupted"})
                        if sc.input_transcription and sc.input_transcription.text:
                            await self.send_json(
                                {
                                    "type": "user_transcript",
                                    "text": sc.input_transcription.text,
                                    "is_final": bool(getattr(sc.input_transcription, "finished", False)),
                                }
                            )
                        if sc.output_transcription and sc.output_transcription.text:
                            await self.send_json(
                                {
                                    "type": "agent_transcript",
                                    "text": sc.output_transcription.text,
                                    "is_final": bool(getattr(sc.output_transcription, "finished", False)),
                                }
                            )
                        if sc.model_turn and sc.model_turn.parts:
                            for part in sc.model_turn.parts:
                                if part.inline_data and part.inline_data.data and not self._suppress_audio:
                                    b64 = base64.b64encode(part.inline_data.data).decode("ascii")
                                    await self.send_json({"type": "audio_chunk", "data": b64})
                        if sc.turn_complete:
                            if saw_tool_call:
                                saw_tool_call = False
                            else:
                                self._suppress_audio = False
                                await self.send_json({"type": "turn_complete"})

                    if resp.tool_call and resp.tool_call.function_calls:
                        saw_tool_call = True
                        responses = []
                        for fc in resp.tool_call.function_calls:
                            result = await self._execute_tool(fc.name, dict(fc.args or {}))
                            responses.append(
                                types.FunctionResponse(id=fc.id, name=fc.name, response=result)
                            )
                        await session.send_tool_response(function_responses=responses)
                if not got_any:
                    return

        t_in = asyncio.create_task(pump_browser_to_live())
        t_out = asyncio.create_task(pump_live_to_browser())
        done, pending = await asyncio.wait({t_in, t_out}, return_when=asyncio.FIRST_COMPLETED)
        for task in pending:
            task.cancel()
            with contextlib.suppress(asyncio.CancelledError, Exception):
                await task
        for task in done:
            if not task.cancelled() and task.exception():
                raise task.exception()
        return "browser_closed" if not self.active else "upstream_closed"

    async def run(self) -> None:
        await self.ws.accept()
        reader_task = asyncio.create_task(self._browser_reader())
        try:
            if GAIL_MARKET_OFFLINE or os.getenv("GAIL_VOICE_OFFLINE") == "1":
                await self._run_fallback_loop("Offline/test mode — using deterministic text channel")
                return

            model = self.model_name
            location = VERTEX_LIVE_LOCATION
            failures = 0
            while self.active:
                try:
                    client = genai.Client(vertexai=True, project=GCP_PROJECT, location=location)
                    config = self._build_live_config()
                    async with client.aio.live.connect(model=model, config=config) as session:
                        failures = 0
                        await self.send_json(
                            {
                                "type": "connection_status",
                                "ready": True,
                                "degraded": False,
                                "session_id": self.session_id,
                                "model": model,
                                "location": location,
                                "voice": self.voice,
                                "persona": self.persona,
                                "language": self.language,
                            }
                        )
                        reason = await self._run_live_stream(session)
                        if reason == "browser_closed":
                            return
                except Exception as e:
                    failures += 1
                    logger.warning("[%s] Gemini Live failure %d (%s @ %s): %s", self.session_id, failures, model, location, e)
                    if failures == 1 and model != FALLBACK_LIVE_MODEL:
                        model = FALLBACK_LIVE_MODEL
                        location = FALLBACK_LIVE_LOCATION
                        self.model_name = model
                    if failures >= MAX_CONSECUTIVE_FAILURES:
                        await self._run_fallback_loop(f"Gemini Live unavailable ({type(e).__name__}); text mode active")
                        return
                    await asyncio.sleep(0.3 * failures)
        finally:
            self.active = False
            reader_task.cancel()
            with contextlib.suppress(asyncio.CancelledError, Exception):
                await reader_task


async def handle_live_websocket(
    websocket: WebSocket,
    *,
    session_id: str,
    persona: PersonaId = "director_marketing",
    language: str = "en",
) -> None:
    mgr = GailLiveSessionManager(
        websocket, session_id=session_id, persona=persona, language=language
    )
    await mgr.run()
