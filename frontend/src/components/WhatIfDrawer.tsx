import { RotateCcw, X } from 'lucide-react';
import { useState } from 'react';
import { WhatIfParams } from '../contracts/answerContract';

interface Props {
  open: boolean;
  loading: boolean;
  onClose: () => void;
  onRun: (params: WhatIfParams) => void;
}

const DEFAULTS: WhatIfParams = {
  risk_limit_inr_crore: 800,
  budget_usd_mmbtu: 22.0,
  lead_time_days: 45,
  qatar_restart_month: 'none',
};

export function WhatIfDrawer({ open, loading, onClose, onRun }: Props) {
  const [params, setParams] = useState<WhatIfParams>(DEFAULTS);

  if (!open) return null;

  const update = (patch: Partial<WhatIfParams>) => {
    const next = { ...params, ...patch };
    setParams(next);
    onRun(next);
  };

  return (
    <div className="fixed inset-y-0 right-0 z-40 w-full max-w-md bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-700 shadow-2xl flex flex-col">
      <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between">
        <div>
          <h3 className="text-base font-bold text-gail-navy dark:text-white">What-If War Room</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Re-runs 10,000-path Monte Carlo + DoA live (&lt;200 ms)
          </p>
        </div>
        <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-5 space-y-6">
        {/* Board Risk Limit */}
        <div className="space-y-2">
          <div className="flex justify-between text-xs font-semibold">
            <span>Board Risk Limit (P95 overrun)</span>
            <span className="text-gail-saffron">₹{params.risk_limit_inr_crore.toLocaleString('en-IN')} Cr</span>
          </div>
          <input
            type="range"
            min={400}
            max={2500}
            step={100}
            value={params.risk_limit_inr_crore}
            onChange={(e) => update({ risk_limit_inr_crore: Number(e.target.value) })}
            className="w-full accent-gail-saffron"
          />
          <p className="text-[11px] text-slate-500">
            Slide above ₹1,600 Cr to watch the recommendation flip from <em>Lock 100%</em> to <em>Lock 50%</em> or <em>Wait</em>.
          </p>
        </div>

        {/* Replacement Budget */}
        <div className="space-y-2">
          <div className="flex justify-between text-xs font-semibold">
            <span>SAP Replacement Budget</span>
            <span className="text-gail-navy dark:text-sky-400">${params.budget_usd_mmbtu.toFixed(1)}/MMBtu</span>
          </div>
          <input
            type="range"
            min={18}
            max={28}
            step={0.5}
            value={params.budget_usd_mmbtu}
            onChange={(e) => update({ budget_usd_mmbtu: Number(e.target.value) })}
            className="w-full accent-gail-navy"
          />
        </div>

        {/* Lead Time */}
        <div className="space-y-2">
          <div className="flex justify-between text-xs font-semibold">
            <span>Procurement Lead Time</span>
            <span>{params.lead_time_days} days</span>
          </div>
          <input
            type="range"
            min={15}
            max={60}
            step={5}
            value={params.lead_time_days}
            onChange={(e) => update({ lead_time_days: Number(e.target.value) })}
            className="w-full accent-gail-navy"
          />
        </div>

        {/* Qatar Restart Scenario */}
        <div className="space-y-2">
          <span className="text-xs font-semibold block">Qatar Force Majeure Restart Scenario</span>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                ['none', 'Full Winter FM (6 cargoes)'],
                ['2027-02', 'Restarts Feb-27 (4 cargoes)'],
                ['2027-01', 'Restarts Jan-27 (2 cargoes)'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                onClick={() => update({ qatar_restart_month: val })}
                className={`text-xs p-2 rounded-lg border text-center transition ${
                  params.qatar_restart_month === val
                    ? 'bg-gail-navy text-white border-gail-navy'
                    : 'border-slate-200 dark:border-slate-700 hover:border-gail-navy'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {loading && <p className="text-xs text-gail-saffron font-medium">Simulating 10,000 winter paths…</p>}
      </div>

      <div className="p-4 border-t border-slate-200 dark:border-slate-700 flex items-center justify-between">
        <button
          onClick={() => update(DEFAULTS)}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-gail-navy"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Reset to GAIL Policy
        </button>
        <button
          onClick={onClose}
          className="text-xs font-semibold px-4 py-2 rounded-lg bg-gail-navy text-white"
        >
          Done
        </button>
      </div>
    </div>
  );
}
