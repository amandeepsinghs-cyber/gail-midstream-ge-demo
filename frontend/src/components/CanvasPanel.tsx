import { Building2, FileCheck2, Globe, Layers, Lock, SlidersHorizontal } from 'lucide-react';
import { ReactNode } from 'react';
import { AnswerContract, KpiTile } from '../contracts/answerContract';
import { ArchitectureDiagram } from './ArchitectureDiagram';
import { VegaChart } from './VegaChart';

interface Props {
  contract: AnswerContract;
  darkMode: boolean;
  stageMode: boolean;
  onFollowUp: (prompt: string) => void;
  onOpenWhatIf: () => void;
  onOpenMemo: () => void;
}

function statusDot(tone: KpiTile['tone']) {
  switch (tone) {
    case 'good':
      return 'bg-emerald-500';
    case 'warn':
      return 'bg-amber-500';
    case 'danger':
      return 'bg-red-500';
    default:
      return 'bg-slate-400';
  }
}

function SourcePill({ tag }: { tag: KpiTile['source_tag'] }) {
  if (tag === 'gail') {
    return (
      <span className="inline-flex items-center gap-1 text-[10px] font-medium tracking-wide uppercase text-slate-500 dark:text-slate-400">
        <Building2 className="w-3 h-3" /> GAIL
      </span>
    );
  }
  if (tag === 'market') {
    return (
      <span className="inline-flex items-center gap-1 text-[10px] font-medium tracking-wide uppercase text-slate-500 dark:text-slate-400">
        <Globe className="w-3 h-3" /> Market
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-[10px] font-medium tracking-wide uppercase text-slate-500 dark:text-slate-400">
      <Layers className="w-3 h-3" /> Joined
    </span>
  );
}

function renderInline(text: string): ReactNode[] {
  // Strip raw decorative emojis for institutional polish while preserving bold/code formatting
  const clean = text.replace(/[🏢🌐⚡✅🔴🟢⚠️🛢️👥📄💰✍️⏱️🔭📉💹🧭🎯📑]/g, '').replace(/\s{2,}/g, ' ').trim();
  const tokens = clean.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return tokens.map((tok, i) => {
    if (tok.startsWith('**') && tok.endsWith('**')) {
      return (
        <strong key={i} className="font-semibold text-slate-900 dark:text-white">
          {tok.slice(2, -2)}
        </strong>
      );
    }
    if (tok.startsWith('`') && tok.endsWith('`')) {
      return (
        <code key={i} className="font-mono text-xs px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200">
          {tok.slice(1, -1)}
        </code>
      );
    }
    return tok;
  });
}

function StructuredMarkdown({ text }: { text: string }) {
  const lines = text.split('\n').filter((l) => l.trim().length > 0);
  const tableLines = lines.filter((l) => l.trim().startsWith('|'));
  const nonTableLines = lines.filter((l) => !l.trim().startsWith('|'));

  return (
    <div className="space-y-3 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
      {tableLines.length >= 2 && (
        <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
                {tableLines[0]
                  .split('|')
                  .slice(1, -1)
                  .map((cell, i) => (
                    <th key={i} className="py-2.5 px-3.5 font-semibold">
                      {renderInline(cell)}
                    </th>
                  ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {tableLines.slice(2).map((row, ri) => (
                <tr key={ri} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  {row
                    .split('|')
                    .slice(1, -1)
                    .map((cell, ci) => (
                      <td key={ci} className="py-2.5 px-3.5">
                        {renderInline(cell)}
                      </td>
                    ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="space-y-1.5">
        {nonTableLines.map((line, idx) => {
          const trimmed = line.trim();
          const isSubBullet = line.startsWith('  -') || line.startsWith('  •');
          const isBullet = trimmed.startsWith('- ') || trimmed.startsWith('• ');
          if (isBullet) {
            return (
              <div key={idx} className={`flex items-start gap-2.5 ${isSubBullet ? 'pl-5 text-xs text-slate-600 dark:text-slate-400' : ''}`}>
                <span className="mt-2 w-1.5 h-1.5 rounded-full bg-slate-400 dark:bg-slate-500 shrink-0" />
                <span>{renderInline(trimmed.slice(2))}</span>
              </div>
            );
          }
          return (
            <p key={idx} className="text-slate-700 dark:text-slate-200">
              {renderInline(trimmed)}
            </p>
          );
        })}
      </div>
    </div>
  );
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
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-widest text-slate-400 dark:text-slate-500">
            Decision Intelligence Brief
          </p>
          <h2 className={`${stageMode ? 'text-2xl' : 'text-xl'} font-semibold tracking-tight text-slate-900 dark:text-white mt-0.5`}>
            {contract.title}
          </h2>
          {contract.subtitle && (
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{contract.subtitle}</p>
          )}
        </div>
        <div className="flex items-center gap-2">
          {contract.screen_id === 'q6_montecarlo' && (
            <button
              onClick={onOpenWhatIf}
              className="inline-flex items-center gap-1.5 text-xs font-medium px-3.5 py-2 rounded-md bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:opacity-90 transition"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              Sensitivity Controls
            </button>
          )}
          {Boolean(pr || contract.extra?.memo_html) && (
            <button
              onClick={onOpenMemo}
              className="inline-flex items-center gap-1.5 text-xs font-medium px-3.5 py-2 rounded-md bg-gail-navy text-white hover:opacity-90 transition"
            >
              <FileCheck2 className="w-3.5 h-3.5" />
              {contract.extra?.is_management_report ? 'Preview & Export Report' : 'Approval Memo & Sign-Off'}
            </button>
          )}
        </div>
      </div>

      {/* RBAC Notice */}
      {contract.rbac_masked_fields.length > 0 && (
        <div className="flex items-center gap-2.5 rounded-lg bg-slate-100 dark:bg-slate-800/80 border border-slate-300 dark:border-slate-700 px-4 py-2.5 text-xs text-slate-700 dark:text-slate-200">
          <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
          <span>
            <strong className="font-semibold">Access Control Active:</strong> Commercial LNG contract formulas are restricted for the current persona. Switch to <em>Director (Marketing)</em> to view full landed-cost economics.
          </span>
        </div>
      )}

      {/* Executive Summary */}
      <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-5 py-4">
        <div className="text-[10px] font-semibold uppercase tracking-widest text-slate-400 dark:text-slate-500 mb-1.5">
          Executive Summary
        </div>
        <p className={`${stageMode ? 'text-base' : 'text-sm'} text-slate-800 dark:text-slate-100 leading-relaxed`}>
          {contract.spoken_summary}
        </p>
      </div>

      {/* KPI Grid — Clean Institutional Hairline Cards (No Colored Left Bars) */}
      {contract.kpis.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {contract.kpis.map((k) => (
            <div
              key={k.label}
              className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 flex flex-col justify-between"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <span className={`w-1.5 h-1.5 rounded-full ${statusDot(k.tone)}`} />
                  {k.label}
                </span>
                <SourcePill tag={k.source_tag} />
              </div>
              <div className={`${stageMode ? 'text-2xl' : 'text-xl'} font-semibold tracking-tight tabular-nums text-slate-900 dark:text-white mt-2`}>
                {k.value}
              </div>
              {k.delta && (
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">{k.delta}</div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Visual System Architecture Diagram (Architecture / Why Google Cloud view) */}
      {contract.screen_id === 'why_gemini' && <ArchitectureDiagram />}

      {/* Vega-Lite Charts — Scrollable container so wide graphs never clip */}
      {contract.charts.length > 0 && (
        <div className={`grid grid-cols-1 ${contract.charts.length > 1 ? 'xl:grid-cols-2' : ''} gap-4`}>
          {contract.charts.map((spec, idx) => (
            <div
              key={`${contract.screen_id}-chart-${idx}`}
              className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 overflow-x-auto max-h-[520px] overflow-y-auto"
            >
              <div className="min-w-[420px]">
                <VegaChart spec={spec} darkMode={darkMode} />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* SAP PR Line Items Table (Q7) */}
      {pr && (
        <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                SAP Purchase Requisition · {pr.pr_number}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {pr.system} · Plant {pr.plant} · GL {pr.gl_account} · Audit Hash <code className="font-mono">{pr.audit_hash}</code>
              </p>
            </div>
            <span
              className={`text-[11px] font-semibold uppercase tracking-wide px-2.5 py-1 rounded border ${
                String(pr.status).includes('APPROVED (DEMO)')
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                  : 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800'
              }`}
            >
              {pr.status}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                  <th className="py-2 pr-3 font-semibold">Item</th>
                  <th className="py-2 pr-3 font-semibold">Description</th>
                  <th className="py-2 pr-3 font-semibold">Quantity</th>
                  <th className="py-2 pr-3 font-semibold">Price Basis</th>
                  <th className="py-2 text-right font-semibold">Indicative Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {(pr.lines || []).map((li: any) => (
                  <tr key={li.item}>
                    <td className="py-2.5 pr-3 font-mono text-slate-600 dark:text-slate-400">{li.item}</td>
                    <td className="py-2.5 pr-3 text-slate-800 dark:text-slate-200">{li.description}</td>
                    <td className="py-2.5 pr-3 tabular-nums">{li.quantity}</td>
                    <td className="py-2.5 pr-3 text-slate-500 dark:text-slate-400">{li.price_basis}</td>
                    <td className="py-2.5 text-right font-semibold tabular-nums">
                      ₹{Number(li.indicative_inr_crore).toLocaleString('en-IN')} Cr
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Detailed Supporting Analysis */}
      {contract.markdown_body && (
        <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5">
          <div className="text-[10px] font-semibold uppercase tracking-widest text-slate-400 dark:text-slate-500 mb-3">
            Supporting Analysis
          </div>
          <StructuredMarkdown text={contract.markdown_body} />
        </div>
      )}

      {/* Follow-up Prompts + Provenance Footer */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
        <div className="flex flex-wrap gap-2">
          {contract.follow_ups.map((f) => (
            <button
              key={f}
              onClick={() => onFollowUp(f)}
              className="text-xs px-3 py-1.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-slate-400 dark:hover:border-slate-500 transition"
            >
              {f}
            </button>
          ))}
        </div>
        <div className="text-[11px] text-slate-400 dark:text-slate-500">
          Sources: {contract.sources.map((s) => s.replace(/[🏢🌐]/g, '').trim()).join(' · ')}
        </div>
      </div>
    </div>
  );
}
