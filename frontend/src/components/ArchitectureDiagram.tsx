import { ArrowRight, Building2, Cpu, Database, FileCheck2, Globe, Mic, ShieldCheck } from 'lucide-react';

export function ArchitectureDiagram() {
  return (
    <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-5 overflow-x-auto">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-widest text-slate-400 dark:text-slate-500">
            Reference Architecture · Google Cloud (`og-agentic-ecosystem`)
          </p>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white mt-0.5">
            GAIL Gas Supply Decision Intelligence — End-to-End Flow
          </h3>
        </div>
        <span className="text-[11px] font-medium px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300">
          Cloud Run (`asia-south1`) · Vertex AI `gemini-3.8-live` · Cloud Run IAP + RBAC
        </span>
      </div>

      {/* 3-Column Visual Architecture Grid */}
      <div className="min-w-[760px] grid grid-cols-[1fr_auto_1.35fr_auto_1fr] items-stretch gap-3">
        {/* Column 1: Data Sources */}
        <div className="flex flex-col gap-3">
          <div className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 p-4 space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
              <Building2 className="w-4 h-4 text-gail-navy dark:text-sky-400" />
              GAIL Internal Data Lake (GCS)
            </div>
            <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
              gs://gail-midstream-ge-demo-datalake
            </p>
            <ul className="text-xs text-slate-600 dark:text-slate-300 space-y-1 pt-1">
              <li>• LNG Contract Book (US HH, Qatar Brent)</li>
              <li>• GMS Winter Nominations &amp; Priorities</li>
              <li>• Dahej Terminal Inventory &amp; Lead Times</li>
              <li>• RISE with SAP Open POs, Budget &amp; DoA</li>
              <li>• HVJ SCADA 72h Pressure Historian</li>
            </ul>
          </div>

          <div className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 p-4 space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
              <Globe className="w-4 h-4 text-gail-navy dark:text-sky-400" />
              Live External Market &amp; News
            </div>
            <ul className="text-xs text-slate-600 dark:text-slate-300 space-y-1 pt-1">
              <li>• Yahoo Finance: Live HH, TTF, Brent, FX</li>
              <li>• 5-Year Weekly History (~90% TTF Vol)</li>
              <li>• Institutional Analyst Outlook (2027)</li>
              <li>• Google Search Grounding (Qatar FM News)</li>
            </ul>
            <p className="text-[11px] text-slate-500 pt-1">
              3-tier safety net: Live → GCS Cache → Bundled
            </p>
          </div>
        </div>

        {/* Arrow 1 */}
        <div className="flex items-center justify-center text-slate-400">
          <ArrowRight className="w-5 h-5" />
        </div>

        {/* Column 2: Google Cloud Decision Engine */}
        <div className="rounded-lg border-2 border-gail-navy/80 dark:border-sky-500/60 bg-white dark:bg-slate-900 p-4 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-gail-navy dark:text-sky-300 uppercase tracking-wide">
              Cloud Run Runtime (`asia-south1`)
            </span>
            <span className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-700 dark:text-emerald-300">
              <ShieldCheck className="w-3.5 h-3.5" /> IAP + RBAC
            </span>
          </div>

          <div className="rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/60 p-3 space-y-1">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
              <Mic className="w-3.5 h-3.5 text-gail-navy dark:text-sky-400" />
              Vertex AI `gemini-3.8-live` (Mumbai)
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-300">
              Bidirectional `en-IN` / `hi-IN` native audio (`/ws/live`), half-duplex echo &amp; barge-in gate,
              `ask_gail` + `ui_control` tools, REST `/api/turn` fallback.
            </p>
          </div>

          <div className="rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/60 p-3 space-y-1">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
              <Cpu className="w-3.5 h-3.5 text-gail-navy dark:text-sky-400" />
              Deterministic Python Analytics (FastAPI)
            </div>
            <ul className="text-[11px] text-slate-600 dark:text-slate-300 space-y-0.5">
              <li>• Supply Gap &amp; Contract Landed-Cost Engine</li>
              <li>• 10,000-Path Seeded Monte Carlo (Lock-In vs. Buy-Later)</li>
              <li>• Live What-If Sensitivity (&lt;200 ms) + DoA Routing</li>
              <li>• Chhainsa 24h SARIMAX Line-Pack Model</li>
            </ul>
          </div>

          <div className="rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/60 p-3 space-y-1">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
              <Database className="w-3.5 h-3.5 text-gail-navy dark:text-sky-400" />
              Executive Web Canvas (React + Vega-Lite)
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-300">
              Guided 8-step Demo Flow, Captured Q&amp;A Log, interactive sensitivity sliders, server-enforced RBAC masking.
            </p>
          </div>
        </div>

        {/* Arrow 2 */}
        <div className="flex items-center justify-center text-slate-400">
          <ArrowRight className="w-5 h-5" />
        </div>

        {/* Column 3: Action & Governance */}
        <div className="flex flex-col gap-3">
          <div className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 p-4 space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
              <FileCheck2 className="w-4 h-4 text-gail-navy dark:text-sky-400" />
              RISE with SAP S/4HANA
            </div>
            <ul className="text-xs text-slate-600 dark:text-slate-300 space-y-1 pt-1">
              <li>• Staged Purchase Requisition (`NB`)</li>
              <li>• Status: `AWAITING APPROVAL`</li>
              <li>• DoA Routed by Value (ED / Director / Board)</li>
              <li>• SHA-256 Governance Audit Hash</li>
            </ul>
          </div>

          <div className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 p-4 space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
              <ShieldCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
              Management Distribution
            </div>
            <ul className="text-xs text-slate-600 dark:text-slate-300 space-y-1 pt-1">
              <li>• 8-Section Executive Report (Q1–Q8)</li>
              <li>• Embedded Vega-Lite Charts</li>
              <li>• Published to GCS `curated/executive_reports/`</li>
              <li>• Print / Save PDF, Download HTML, Email Brief</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
