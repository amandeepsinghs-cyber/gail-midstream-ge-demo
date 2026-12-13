import { CheckCircle2, ExternalLink, Printer, X } from 'lucide-react';
import { useState } from 'react';

interface Props {
  open: boolean;
  pr: Record<string, any> | null;
  memoHtml: string;
  memoUrl: string;
  memoPublished: boolean;
  onClose: () => void;
  onSigned: (updatedPr: Record<string, any>) => void;
}

export function ApprovalMemoModal({
  open,
  pr,
  memoHtml,
  memoUrl,
  memoPublished,
  onClose,
  onSigned,
}: Props) {
  const [signing, setSigning] = useState(false);

  if (!open || !pr) return null;

  const isSigned = String(pr.status).includes('APPROVED (DEMO)');

  async function handleSign() {
    if (!pr) return;
    setSigning(true);
    try {
      const res = await fetch(`/api/approval/${pr.pr_number}/sign`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ approver_name: pr.approver || 'Director (Marketing)' }),
      });
      if (res.ok) {
        const data = await res.json();
        onSigned(data.pr);
      }
    } finally {
      setSigning(false);
    }
  }

  function handlePrint() {
    const win = window.open('', '_blank');
    if (win) {
      win.document.write(memoHtml);
      win.document.close();
      win.print();
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-700 w-full max-w-5xl h-[88vh] flex flex-col overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-gail-navy dark:text-white">
              Approval Memo &amp; SAP Sign-Off ({pr.pr_number})
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {pr.status} · Audit Hash <code>{pr.audit_hash}</code>
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Printer className="w-3.5 h-3.5" />
              Print / PDF
            </button>
            {memoPublished && memoUrl.startsWith('http') && (
              <a
                href={memoUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Open in GCS
              </a>
            )}
            <button
              disabled={isSigned || signing}
              onClick={handleSign}
              className={`inline-flex items-center gap-1.5 text-xs font-semibold px-3.5 py-1.5 rounded-lg text-white transition ${
                isSigned ? 'bg-emerald-600 cursor-default' : 'bg-gail-emerald hover:opacity-95'
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              {isSigned ? `Approved (${pr.signed_at})` : signing ? 'Signing…' : 'Approve & Release in SAP (Demo)'}
            </button>
            <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <iframe
          title="GAIL Approval Memo Preview"
          srcDoc={memoHtml}
          className="flex-1 w-full bg-white"
        />
      </div>
    </div>
  );
}
