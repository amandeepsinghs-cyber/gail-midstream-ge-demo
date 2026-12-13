# PROBLEM.md — GAIL Gas Supply Decision Intelligence ("The Winter Call")

## 1. The Business Problem
Qatar LNG is under force majeure. GAIL's long-term Qatar supply cargoes (`LT-QATAR-01`, 2 cargoes/month) are blocked for the Dec–Feb winter window, creating a **6-cargo (19 TBtu) winter supply gap** across GAIL's customer portfolio while global LNG spot prices (TTF) sit near crisis highs (~90% annualised volatility).

**The critical commercial call:** Do we **lock in replacement cargoes now** at today's winter futures, **lock in half**, or **wait** and buy month by month before each month's 45-day contracting deadline?

## 2. Why Existing Systems Cannot Answer Alone
- **Market terminals (Bloomberg / Refinitiv):** Know live TTF, Henry Hub, Brent, and futures — but know nothing about GAIL's contract book, Dahej tank usable stock, priority customer commitments (Fertilizer & CGD), SAP open purchase orders, replacement budget, or board risk limit.
- **Internal ERP (RISE with SAP S/4HANA / GMS):** Knows GAIL's open POs, budget, inventory, and delegation of authority — but cannot join live global futures, 5-year volatility, analyst forecasts, and live news into a 10,000-path stochastic risk decision.

## 3. Target Outcome for the Cloud Run + Voice Demo
1. **Unify both worlds in one executive conversation:** 🏢 GAIL internal data (`gs://gail-midstream-ge-demo-datalake`) + 🌐 live Yahoo Finance prices & Google Search news → deterministic Monte Carlo risk decision → human-approved SAP Purchase Requisition & executive memo.
2. **Voice-first boardroom experience (Yukti pattern):** Bilingual Indian English / Hindi / Hinglish live voice (`/ws/live`) with echo-safe barge-in, instant canvas updates, and voice UI control — plus a 7-step Executive Storyboard Rail and typed fallback (`/api/turn`) so stage demos never stall.
3. **Prove live model reactivity:** Interactive **What-If War-Room** (sliders + voice) lets executives change the board risk limit, budget, lead time, or Qatar restart month and watch the recommendation and Delegation of Authority approver update in real time.
4. **Governance & RBAC by design:** Commercial contract formulas are server-masked for non-Marketing personas; SAP orders are always staged as `AWAITING APPROVAL` with an audit hash.

## 4. Explicit Demo Defaults
- **Reference Date (`DEMO_AS_OF_DATE`):** Defaults to `2026-09-24` (configurable via env var) so the 23-day contracting deadline for December cargoes and Dec–Feb winter futures remain consistent on any calendar date.
- **Shared GCP Infrastructure:** Reuses `og-agentic-ecosystem` (`asia-south1` Cloud Run, `us-central1` Vertex AI Gemini Live) and `gs://gail-midstream-ge-demo-datalake/`.
