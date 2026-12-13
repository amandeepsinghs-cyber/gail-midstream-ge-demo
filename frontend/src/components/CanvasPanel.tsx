import { FileCheck2, Lock, SlidersHorizontal, Sparkles } from 'lucide-react';
import { AnswerContract, KpiTile } from '../contracts/answerContract';
import { VegaChart } from './VegaChart';

interface Props {
  contract: AnswerContract;
  darkMode: boolean;
  stageMode: boolean;
  onFollowUp: (prompt: string) => void;
  onOpenWhatIf: () => void;
  onOpenMemo: () => void;
}

function toneBorder(tone: KpiTile['tone']) {
  switch (tone) {
    case 'good':
      return 'border-l-4 border-l-emerald-600';
    case 'warn':
      return 'border-l-4 border-l-amber-500';
    case 'danger':
      return 'border-l-4 border-l-red-600';
    default:
      return 'border-l-4 border-l-gail-navy dark:border-l-sky-400';
  }
}

function sourceBadge(tag: KpiTile['source_tag']) {
  if (tag === 'gail') return '🏢 GAIL';
  if (tag === 'market') return '🌐 Market';
  return '🏢 + 🌐 Joined';
}

export function CanvasPanel({
  contract,
  darkMode,
  stageMode,
  onFollowUp,
  onOpenWhatIf,
  onOpenMemo,
}: Props) {
  const pr = contract.extra?.pr as Record<string, any> | undefined;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className={`${stageMode ? 'text-2xl' : 'text-xl'} font-bold text-gail-navy dark:text-white`}>
            {contract.title}
          </h2>
          {contract.subtitle && (
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{contract.subtitle}</p>
          )}
        </div>
        <div className="flex items-center gap-2">
          {contract.screen_id === 'q6_montecarlo' && (
            <button
              onClick={onOpenWhatIf}
              className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg bg-gail-saffron text-white hover:opacity-95 shadow-sm"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              What-If War Room
            </button>
          )}
          {pr && (
            <button
              onClick={onOpenMemo}
              className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg bg-gail-emerald text-white hover:opacity-95 shadow-sm"
            >
              <FileCheck2 className="w-3.5 h-3.5" />
              Preview Approval Memo &amp; Sign-Off
            </button>
          )}
        </div>
      </div>

      {/* RBAC Notice */}
      {contract.rbac_masked_fields.length > 0 && (
        <div className="flex items-center gap-2 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700 px-4 py-2.5 text-xs text-amber-900 dark:text-amber-200">
          <Lock className="w-4 h-4 shrink-0" />
          <span>
            <strong>RBAC Enforced:</strong> Commercial LNG contract pricing formulas are masked for the current persona.
            Switch to <em>Director (Marketing)</em> to view full landed-cost formulas.
          </span>
        </div>
      )}

      {/* KPI Strip */}
      {contract.kpis.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {contract.kpis.map((k) => (
            <div
              key={k.label}
              className={`rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-4 shadow-sm ${toneBorder(k.tone)}`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  {k.label}
                </span>
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300">
                  {sourceBadge(k.source_tag)}
                </span>
              </div>
              <div className={`${stageMode ? 'text-2xl' : 'text-xl'} font-bold text-slate-900 dark:text-white mt-1`}>
                {k.value}
              </div>
              {k.delta && <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{k.delta}</div>}
            </div>
          ))}
        </div>
      )}

      {/* Executive Spoken Summary Callout */}
      <div className="rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 px-4 py-3 flex items-start gap-2.5">
        <Sparkles className="w-4 h-4 text-gail-saffron shrink-0 mt-0.5" />
        <p className={`${stageMode ? 'text-base' : 'text-sm'} text-slate-800 dark:text-slate-100 leading-relaxed`}>
          {contract.spoken_summary}
        </p>
      </div>

      {/* Vega-Lite Charts */}
      {contract.charts.length > 0 && (
        <div className={`grid grid-cols-1 ${contract.charts.length > 1 ? 'xl:grid-cols-2' : ''} gap-4`}>
          {contract.charts.map((spec, idx) => (
            <div
              key={`${contract.screen_id}-chart-${idx}`}
              className="rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-4 shadow-sm"
            >
              <VegaChart spec={spec} darkMode={darkMode} />
            </div>
          ))}
        </div>
      )}

      {/* SAP PR Line Items Preview (Q7) */}
      {pr && (
        <div className="rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-4 shadow-sm space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-gail-navy dark:text-white">
                SAP Purchase Requisition {pr.pr_number}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {pr.system} · Plant {pr.plant} · GL {pr.gl_account} · Audit Hash <code>{pr.audit_hash}</code>
              </p>
            </div>
            <span
              className={`text-xs font-semibold px-2.5 py-1 rounded-full ${
                String(pr.status).includes('APPROVED (DEMO)')
                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200'
                  : 'bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-200'
              }`}
            >
              {pr.status}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400">
                  <th className="py-2 pr-3">Item</th>
                  <th className="py-2 pr-3">Description</th>
                  <th className="py-2 pr-3">Quantity</th>
                  <th className="py-2 pr-3">Price Basis</th>
                  <th className="py-2 text-right">Indicative Value</th>
                </tr>
              </thead>
              <tbody>
                {(pr.lines || []).map((li: any) => (
                  <tr key={li.item} className="border-b border-slate-100 dark:border-slate-700/60">
                    <td className="py-2 pr-3 font-mono">{li.item}</td>
                    <td className="py-2 pr-3">{li.description}</td>
                    <td className="py-2 pr-3">{li.quantity}</td>
                    <td className="py-2 pr-3 text-slate-500 dark:text-slate-400">{li.price_basis}</td>
                    <td className="py-2 text-right font-semibold">₹{Number(li.indicative_inr_crore).toLocaleString('en-IN')} Cr</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Detailed Breakdown */}
      {contract.markdown_body && (
        <div className="rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-4 shadow-sm">
          <div className="text-sm text-slate-700 dark:text-slate-200 whitespace-pre-line leading-relaxed">
            {contract.markdown_body.replace(/\*\*/g, '')}
          </div>
        </div>
      )}

      {/* Follow-up Chips + Provenance Footer */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-slate-700">
        <div className="flex flex-wrap gap-2">
          {contract.follow_ups.map((f) => (
            <button
              key={f}
              onClick={() => onFollowUp(f)}
              className="text-xs px-3 py-1.5 rounded-full bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:border-gail-navy dark:hover:border-sky-400 transition"
            >
              {f}
            </button>
          ))}
        </div>
        <div className="text-[11px] text-slate-500 dark:text-slate-400">
          Sources: {contract.sources.join(' · ')}
          {contract.data_note ? ` — ${contract.data_note}` : ''}
        </div>
      </div>
    </div>
  );
}
