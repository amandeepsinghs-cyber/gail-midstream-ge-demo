# DEMO_SCRIPT.md — GAIL Gas Supply Decision Intelligence (Cloud Run + Voice)

> **Format:** 7–10 minute live executive demo (Voice + Interactive Canvas + What-If War Room + SAP Sign-Off)  
> **Stage Mode URL:** `https://<cloud-run-url>/?stage=1`

---

## Opening (30 sec)
> *"Qatar LNG is under force majeure. GAIL is short six cargoes this winter while European TTF sits near record highs. Bloomberg knows the market. SAP knows GAIL. Today I'll show how Google Cloud puts both into one voice-first executive decision — and stages the action back into SAP."*

---

## Act 1 — Data First (Q1–Q3)
1. **Q1 Winter Supply Gap** *(Voice or click Step 1)*  
   - **Say / Ask:** *"What is the impact of the Qatar force majeure on our winter gas supply?"*
   - **Highlight:** 6 cargoes (19 TBtu) short Dec–Feb; priority Fertilizer & CGD protected; **₹184 Cr exposure per $1/MMBtu**.
2. **Q2 GAIL Internal Position** *(Voice or click Step 2)*  
   - **Say / Ask:** *"Check our own position: inventory and customer commitments."*
   - **Highlight:** **23 days left** to contract December cargoes (45-day lead time); Dahej usable stock (3.6 TBtu) cannot absorb a missed month; Qatar PO blocked in SAP; Approver = Director (Marketing).
3. **Q3 Live Market + RBAC Moment** *(Voice or click Step 3)*  
   - **Say / Ask:** *"What is gas costing today, and what does that mean for our contracts and budget?"*
   - **Highlight:** Live Henry Hub, TTF, Brent; US contract landed cost (~$10.9) vs spot replacement (~$24.9).
   - **RBAC Wow Moment:** Switch top-bar persona to **Control Room Engineer (RBAC)** → commercial contract formulas immediately mask with a server-enforced lock banner. Switch back to **Director (Marketing)**.

---

## Act 2 — Analysis & Live What-If Decision (Q4–Q6)
4. **Q4 5-Year History & Q5 Analyst Outlook** *(Click Steps 4 & 5 or ask by voice)*  
   - **Highlight:** ~90% annualised TTF volatility and wide analyst disagreement (€31–€100/MWh) make waiting a high-variance bet.
5. **Q6 Monte Carlo Decision + Interactive What-If War Room** *(Voice or click Step 6)*  
   - **Say / Ask:** *"Run a Monte Carlo simulation of winter prices and test three options against our risk limit and deadlines."*
   - **Highlight:** 10,000 seeded paths; waiting saves on average, but in a 1-in-20 bad winter breaches the ₹800 Cr board risk limit → **Lock in 100% now**.
   - **Live What-If Wow Moment:** Click **What-If War Room**, slide **Board Risk Limit** from ₹800 Cr → **₹1,800 Cr** (or toggle *Qatar restarts in Jan-27*) → watch the 10,000-path chart and recommendation flip live in <200 ms. Reset to GAIL Policy.

---

## Act 3 — Action & Optional Operations Pivot (Q7–Q8)
6. **Q7 Approval Memo & SAP Sign-Off** *(Voice or click Step 7)*  
   - **Say / Ask:** *"Prepare the approval and stage it in SAP."*
   - **Highlight:** Staged `PR-XXXXXXXX` (`AWAITING APPROVAL`) with SHA-256 audit hash. Click **Preview Approval Memo & Sign-Off** to show the embedded Vega charts inside the branded HTML memo, then click **Approve & Release in SAP (Demo)**.
7. **Q8 Optional Operations Pivot (HVJ Pipeline)** *(Click Step 8 or ask by voice)*  
   - **Say / Ask:** *"Can the HVJ pipeline carry the extra Dahej volume?"*
   - **Highlight:** Chhainsa 24h SARIMAX line-pack forecast + Vijaipur compressor setpoint (+3.8% throughput, Project Sanchay savings).

## Closing
Click **Why Google Cloud?** (or ask by voice) to show the 3-column Bloomberg vs SAP vs Google Cloud summary.
