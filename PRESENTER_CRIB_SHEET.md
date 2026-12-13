# Presenter Crib Sheet — GAIL Cloud Run + Voice ("The Winter Call")

| Step | Click or Speak (EN / Hindi / Hinglish) | Point At |
|---|---|---|
| **1. Gap** | *"What is the impact of the Qatar force majeure on our winter gas supply?"* | 6 cargoes (19 TBtu), ₹184 Cr/$1, Priority protected |
| **2. Position** | *"Check our own position: inventory and customer commitments."* | 23-day deadline, Dahej 3.6 TBtu unusable for full month, blocked SAP PO |
| **3. Market + RBAC** | *"What is gas costing today for our contracts and budget?"* | Live TTF vs US contract; toggle **Control Room Engineer** to show RBAC masking |
| **4. History** | *"How have gas prices moved over the last 5 years?"* | 2022 & 2026 spikes, ~90% annualised volatility |
| **5. Analysts** | *"What do the experts expect for 2027?"* | Consensus below today, wide analyst spread |
| **6. Monte Carlo + What-If** | *"Run a Monte Carlo simulation and recommend a strategy."* | 10,000 paths → **Lock 100%**; open **What-If** & slide risk limit to ₹1,800 Cr |
| **7. Approval** | *"Prepare the approval and stage it in SAP."* | `PR-XXXXXXXX` `AWAITING APPROVAL`, open **Inline Memo Preview** & click **Approve (Demo)** |
| **8. HVJ Ops (opt)** | *"Can the HVJ pipeline carry the extra Dahej volume?"* | SARIMAX 24h forecast prevents 76 kg/cm² floor breach |

### Voice Tips (Yukti Pattern)
- **Interrupt / Barge-in:** Tap the orange Voice Orb or press `Space` at any time.
- **Languages:** Switch `EN / हिं / Hinglish` in the bottom voice bar, or say *"Speak in Hindi"*.
- **Voice UI Control:** Say *"Switch to dark mode"*, *"Open What-If"*, *"Open approval memo"*, or *"Go back"*.
- **Zero-risk fallback:** If venue Wi-Fi blocks WebSockets, every Storyboard button and the bottom text box work over REST (`/api/turn`).
