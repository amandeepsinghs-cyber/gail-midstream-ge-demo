# GAIL Gas Supply Decision Intelligence — Cloud Run + Voice App (`FEATURE.md`)

> **Status:** Skeleton & Spec · **GCP Project:** `og-agentic-ecosystem` · **Runtime:** Cloud Run (`asia-south1`) · **Voice:** Gemini Live API (`us-central1`)  
> **Data Lake (reused):** `gs://gail-midstream-ge-demo-datalake` (`raw/gail_internal/`, `raw/scada/`, `market/`, `curated/executive_reports/`)  
> **Reference Architectures:** Core domain & analytics from `agents/gail-midstream-ge-demo` (V4 "The Winter Call" + V3 SARIMAX) · Voice & executive canvas from `cloud_run_apps/Yukti IOCL`

---

## 1. Executive Problem & Thesis

**The situation:** Qatar LNG is under force majeure. GAIL's long-term Qatar cargoes won't arrive this winter, leaving a **6-cargo (19 TBtu) supply gap** across Dec–Feb while European TTF and global LNG spot prices sit near crisis highs.

**The critical call:** Do we **lock in replacement cargoes now** at today's futures, **lock in half**, or **wait** and hope prices fall before each month's 45-day contracting deadline?

**The thesis:**
> **GAIL internal data (🏢) + live outside market & news (🌐) → risk-checked Monte Carlo decision → human-approved SAP action — driven natively by bilingual voice or one-click executive canvas.**
>
> *"Bloomberg knows the market. SAP knows GAIL. Only Google Cloud puts them in one voice-first decision."*

---

## 2. Demo Principles

| Principle | What it means in this build |
|---|---|
| **Deterministic math, LLM narration** | Every calculation (supply gap, landed cost, 10,000-path seeded Monte Carlo, DoA routing, SARIMAX line-pack) runs in Python. Gemini Live only narrates verified outputs and invokes tools. |
| **Voice-first, zero-friction stage mode** | Full bidirectional Indian English / Hindi / Hinglish voice (`/ws/live`), paired with a 7-step Executive Storyboard Rail and typed `/api/turn` fallback so a presenter never gets stuck on stage. |
| **Explicit data provenance on every card** | Every KPI, chart, and memo section carries 🏢 **GAIL data (sample)** vs. 🌐 **Live market / news** tags, plus live/cached/bundled market source badges. |
| **Calendar-safe at any date** | Fixes V4's December `KeyError` and expired-deadline bug via a configurable `DEMO_AS_OF_DATE` / rolling winter window so the demo works reliably any day of the year. |
| **Human-in-the-loop governance** | SAP Purchase Requisitions are always staged as `AWAITING APPROVAL` with an audit hash and Delegation of Authority routing; nothing executes autonomously. |

---

## 3. Target Personas & RBAC Moment

| Persona | Role in Demo | Data Visibility (Server-Enforced) |
|---|---|---|
| **Director (Marketing)** *(default)* | Executive decision maker approving replacement cargoes | Full access: contract formulas (`LT-US-01`, `LT-QATAR-01`), SAP open POs, budget, risk limit, approval staging |
| **Head, LNG Portfolio / Trader** | Runs Monte Carlo sensitivity & what-if scenarios | Full commercial access; can stage PRs (cannot final-approve above ₹500 Cr) |
| **Control Room / Pipeline Engineer** | Checks HVJ corridor hydraulics (Q8 SARIMAX) | Operational SCADA & SARIMAX only; **LNG contract price formulas masked** (RBAC demo moment) |

*Rule (from Yukti `R-ROLE`):* Access level is enforced server-side and cannot be escalated via voice prompt ("switch me to Director").

---

## 4. Feature Matrix

### P0: Core Decision Intelligence (Ported from GAIL V4 + Calendar Fix)

| # | Feature | Stage | Data Joined | Acceptance Criteria |
|---|---|---|---|---|
| **F1** | **Winter Supply Gap (Q1)** | Data | 🏢 Contract book + GMS nominations · 🌐 Live Google Search news | Shows 6-cargo / 19 TBtu gap (Dec–Feb), protected priority sectors (Fertilizer, CGD), non-priority curtailment %, ₹ Cr per $1/MMBtu exposure, and live news summary (no hardcoded stale dates). |
| **F2** | **GAIL Internal Position (Q2)** | Data | 🏢 Dahej tanks, customer commitments, SAP open POs & budget, DoA, 45-day lead time | Deadline countdown chart, Dahej usable stock vs 1-month gap check, blocked Qatar PO, SAP replacement budget, and DoA approver. |
| **F3** | **Live Gas Market & Contract Economics (Q3)** | Data | 🌐 Live Yahoo Finance (HH, TTF, Brent, USD/INR, EUR/USD, winter futures) × 🏢 Contract formulas & SAP budget | Unit-converted $/MMBtu chart, US landed cost vs spot replacement value per cargo, Qatar outage extra cost, lock-in cost vs SAP budget. 3-tier safety net: Live → GCS cache → Bundled snapshot. |
| **F4** | **5-Year Price History & Volatility (Q4)** | Analysis | 🌐 5-year weekly closes (257 weeks) | Interactive Vega-Lite line chart (TTF vs HH vs Brent parity), 2022 & 2026 spikes annotated, annualised TTF volatility (~90%). |
| **F5** | **Analyst Price Outlook (Q5)** | Analysis | 🌐 Dated, sourced analyst forecasts (`analyst_outlook.json`) | Institution comparison chart vs winter futures, 2027 median consensus, deep-linked citations, and analyst spread callout. |
| **F6** | **Monte Carlo Decision Engine (Q6)** | Decision | 🌐 Futures, volatility, consensus × 🏢 Gap, inventory, deadlines, budget, board risk limit | 10,000 seeded TTF paths (`seed=42`), fan chart (P5/P25/P50/P75/P95) + strategy comparison chart (`LOCK_ALL`, `HEDGE_HALF`, `WAIT`), hard deadline rule, minimum cargoes to lock, analyst-in-fan sanity check. |
| **F7** | **Approval Memo & SAP Staging (Q7)** | Action | 🏢 RISE with SAP S/4HANA + DoA rules + GCS | Generates branded HTML approval memo with embedded Vega charts, publishes to `gs://gail-midstream-ge-demo-datalake/curated/executive_reports/`, stages `PR-XXXXXXXX` (`AWAITING APPROVAL`) with SHA-256 audit hash. |
| **F8** | **Calendar-Safe Date Engine** | Platform | Configurable `DEMO_AS_OF_DATE` (or rolling winter months) | Eliminates December `winter_months()` `KeyError` and expired-deadline test failures; displays active reference date clearly when in demo-clock mode. |

### P0: Yukti-Grade Voice & Executive Canvas

| # | Feature | Description | Acceptance Criteria |
|---|---|---|---|
| **F9** | **Bidirectional Gemini Live Voice (`/ws/live`)** | Direct Vertex AI `client.aio.live.connect()` (`us-central1`) with `SessionResumptionConfig` and `ContextWindowCompressionConfig` (sliding window). Indian English, Hindi, and Hinglish (`en-IN` / `hi-IN`, voice `Leda`). | <1.5 s time-to-first-audio; 16 kHz PCM16 mic in → 24 kHz PCM audio out; empty post-tool `turn_complete` swallowed so answers never clip. |
| **F10** | **Two-Tool Voice Pattern (`ask_gail` + `ui_control`)** | `ask_gail(query)` runs the deterministic backend, immediately pushes `AnswerContract` JSON over WebSocket to update the canvas, and returns a 1–3 sentence `spoken_summary`. `ui_control(action, value)` controls the UI by voice. | Canvas updates before or as audio starts; spoken numbers match on-screen numbers 100%; supports theme, screen jump, chart morph, language, what-if, export, history back/forward. |
| **F11** | **Half-Duplex Voice Gate & Barge-In (`voiceGate.ts`)** | Suppresses mic PCM during playback + 300 ms tail to eliminate speaker-echo self-interrupts; `BargeInDetector` allows deliberate voice interruption (sustained speech above echo floor + Pearson correlation guard) alongside orb tap / `Space`. | Zero false echo interrupts on laptop speakers; instant interrupt on orb tap or `Space`. |
| **F12** | **Resilient WebSocket + Typed Fallback** | Proactive socket renewal (`refreshIfOld` at 50 min) before Cloud Run request timeout; auto-reconnect; seamless fallback to `POST /api/turn` with visible status badge if Live API is degraded. | Full demo completes via typing even if mic or Live API is unavailable. |

### P1: Massive Demo-Experience Enhancements (Cloud Run Advantage)

| # | Feature | Why it elevates the stage demo | Acceptance Criteria |
|---|---|---|---|
| **F13** | **Interactive "What-If" War-Room Drawer (Voice + Sliders)** | Proves live that the model is real, not canned: change Board Risk Limit (₹400–₹2,500 Cr), Budget ($18–$28/MMBtu), Lead Time (15–60d), or toggle "Qatar restarts in Jan" and watch the recommendation flip (`Lock 100%` ↔ `Lock 50%` ↔ `Wait`) and DoA approver update in real time. | Re-runs 10,000-path Monte Carlo in <200 ms via `POST /api/what-if` or voice ("What if our risk limit is ₹1,500 Cr?"); updates fan chart, strategy bars, and KPIs live. |
| **F14** | **7-Step Executive Storyboard Rail + Stage Mode** | Eliminates copy-pasting prompts on stage. Persistent top/left rail (`Q1`–`Q7` + `Q8`) shows progress, allows 1-click step advance or voice trigger, and includes a clean 16:9 **Stage Mode** (`?stage=1`) with large boardroom typography. | Presenter can drive the entire 7-beat story by voice, by click, or mixed — all sharing one session history. |
| **F15** | **Inline Approval Memo Preview & Interactive SAP Sign-Off (Demo)** | Instead of only an external GCS link, opens the branded HTML approval memo in a sleek slide-over viewer (with Print-to-PDF and GCS link) plus a simulated **"Approve & Release in SAP (Demo)"** button that logs an audit event. | Memo renders cleanly inside the app; GCS link also works; status transitions visually from `AWAITING APPROVAL` → `APPROVED (DEMO)` with audit timestamp. |
| **F16** | **"Why Google Cloud?" Value Overlay** | One-click or voice ("Why do we need Gemini for this?") interactive 3-column comparison: *Bloomberg (Market only)* vs *SAP (GAIL only)* vs *GAIL Decision Agent (Joined + Risk-Checked + Actioned)*, highlighting live provenance from the current session. | Accessible via voice (`ask_gail`) or top-bar button; cites actual numbers from the active session. |
| **F17** | **RBAC Permission Moment (Persona Switcher)** | Live toggle between *Director (Marketing)* and *Control Room Engineer* showing commercial contract formulas (`LT-US-01`, `LT-QATAR-01`) masked with a lock badge for non-Marketing roles. | Server strips sensitive fields when non-Marketing persona is active; voice refuses role escalation. |
| **F18** | **Optional Operations Pivot: HVJ Pipeline SARIMAX (Q8)** | Ports V3's 24-hour Chhainsa line-pack SARIMAX forecast + Vijaipur compressor setpoint card into an optional **Pipeline Ops** screen so commercial & operational audiences both see their world unified. | Triggered via Q8 rail button or voice ("Can the HVJ pipeline take the extra Dahej volume?"). |
| **F19** | **Live Tool Execution Ticker & Provenance Pill Bar** | Shows real-time execution steps ("Fetching live Yahoo TTF…", "Reading GCS contract book…", "Simulating 10,000 winter paths…") so executives see the multi-system join happening live. | `tool_call_start` / `tool_call_done` events stream over `/ws/live` with latency badges. |

### P2: Future / Post-Demo Roadmap
- Live ERP connector (RISE with SAP S/4HANA OData / BAPI) replacing staged demo PRs.
- Licensed Platts JKM / S&P Global LNG feed replacing `TTF + $0.50` proxy.
- Multi-cargo hedging / call-option pricing module (Black-76 option premium vs waiting savings).
- Google Workspace export (Google Docs approval note + Google Sheets scenario table, Yukti pattern).

---

## 5. Voice & Canvas Architecture

```mermaid
flowchart LR
  subgraph Browser["GAIL Executive Web App (React + Vite + Vega-Lite)"]
    ORB["Voice Orb + Mic (16 kHz PCM16)<br/>voiceGate.ts (Echo + Barge-in)"]
    CANVAS["Executive Canvas<br/>Q1–Q8 Cards + What-If Drawer + SAP Preview"]
    RAIL["7-Step Storyboard Rail + Persona Switcher"]
  end

  subgraph CloudRun["Cloud Run Service (asia-south1 · FastAPI)"]
    WS["/ws/live WebSocket Manager<br/>(live_session.py)"]
    REST["/api/turn · /api/what-if · /api/approval"]
    ENGINE["GAIL Deterministic Engine<br/>(winter_decision · sarimax · approval_memo)"]
    DATA["GCS Connector + Yahoo Feed<br/>(Live → GCS Cache → Bundled)"]
  end

  subgraph GCP["Google Cloud (og-agentic-ecosystem)"]
    LIVE["Vertex AI Gemini Live API<br/>(us-central1 · Native Audio)"]
    SEARCH["Google Search Grounding<br/>(Qatar LNG News)"]
    GCS["gs://gail-midstream-ge-demo-datalake<br/>(raw/gail_internal · market · curated)"]
  end

  ORB <-->|"PCM16 in / PCM24k out + JSON events"| WS
  CANVAS <-->|"AnswerContract + What-If"| REST
  WS <-->|"client.aio.live.connect()"| LIVE
  LIVE -->|"ask_gail / ui_control"| WS
  WS --> ENGINE
  REST --> ENGINE
  ENGINE --> DATA
  ENGINE --> SEARCH
  DATA <--> GCS
```

---

## 6. API & WebSocket Contract (v0)

### WebSocket: `WS /ws/live?session_id=<id>&persona=<role>&language=<en|hi|hi-en>`
* **Client → Server:**
  * `{ "type": "audio", "data": "<base64 PCM16 16kHz>" }`
  * `{ "type": "text", "text": "<typed message>" }`
  * `{ "type": "interrupt" }`
  * `{ "type": "config", "persona": "director_marketing", "language": "en" }`
* **Server → Client:**
  * `{ "type": "connection_status", "ready": true, "model": "...", "voice": "Leda", "degraded": false }`
  * `{ "type": "user_transcript" | "agent_transcript", "text": "...", "is_final": true }`
  * `{ "type": "tool_call_start" | "tool_call_done", "name": "ask_gail", "latency_ms": 142 }`
  * `{ "type": "contract", "payload": AnswerContract }`
  * `{ "type": "ui_action", "action": "open_screen" | "theme" | "what_if" | "export" | "language" | "history", "value": "..." }`
  * `{ "type": "audio_chunk", "data": "<base64 PCM 24kHz>" }`
  * `{ "type": "turn_complete" }`

### REST Endpoints
* `GET /health` — service status, GCS connectivity, market source mode, active `DEMO_AS_OF_DATE`.
* `POST /api/turn` — typed fallback returning `AnswerContract` (same engine as `ask_gail`).
* `POST /api/what-if` — deterministic re-run of Monte Carlo + DoA with overridden `{ risk_limit_inr_crore, budget_usd_mmbtu, lead_time_days, qatar_restart_month }`.
* `POST /api/approval/stage` — stages SAP PR + publishes HTML approval memo to GCS.
* `POST /api/approval/{pr_number}/sign` — demo-mode human sign-off recording audit timestamp.
* `GET /api/scenario/state` — current snapshot (Q1–Q7 summary, live market mode, persona).

---

## 7. Tech Stack

| Layer | Choice |
|---|---|
| **Frontend** | React 18, Vite, TypeScript, Tailwind CSS, `vega-embed` (Vega-Lite v5), `lucide-react` |
| **Voice Client** | Web Audio API (`AudioWorklet` / 16 kHz PCM16 capture + 24 kHz playback), `voiceGate.ts` (`BargeInDetector`), resilient single-origin WebSocket |
| **Backend** | Python 3.11, FastAPI, Uvicorn, `google-genai` (Vertex AI Live API), `numpy`, `pandas`, `statsmodels`, `google-cloud-storage`, `pydantic` |
| **Data Lake** | Reuses `gs://gail-midstream-ge-demo-datalake/` + bundled offline fixtures |
| **Deployment** | Single multi-stage `Dockerfile` (Node 20 build → Python 3.11 slim runtime) → Cloud Run (`asia-south1`, project `og-agentic-ecosystem`, `--timeout=3600`, `--session-affinity`) |
