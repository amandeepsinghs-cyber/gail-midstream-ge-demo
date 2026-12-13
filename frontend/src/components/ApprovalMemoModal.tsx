import { Check, CheckCircle2, Copy, Download, ExternalLink, Printer, X } from 'lucide-react';
import { useState } from 'react';

interface Props {
  open: boolean;
  pr: Record<string, any> | null;
  memoHtml: string;
  memoUrl: string;
  memoPublished: boolean;
  isManagementReport?: boolean;
  filename?: string;
  emailSummary?: string;
  onClose: () => void;
  onSigned: (updatedPr: Record<string, any>) => void;
}

export function ApprovalMemoModal({
  open,
  pr,
  memoHtml,
  memoUrl,
  memoPublished,
  isManagementReport = false,
  filename = 'GAIL_Report.html',
  emailSummary = '',
  onClose,
  onSigned,
}: Props) {
  const [signing, setSigning] = useState(false);
  const [copied, setCopied] = useState(false);

  if (!open || !memoHtml) return null;

  const isSigned = pr ? String(pr.status).includes('APPROVED (DEMO)') : false;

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

  function handleDownload() {
    const blob = new Blob([memoHtml], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleCopyEmail() {
    if (!emailSummary) return;
    await navigator.clipboard.writeText(emailSummary);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 rounded-xl shadow-2xl border border-slate-200 dark:border-slate-700 w-full max-w-5xl h-[90vh] flex flex-col overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              {isManagementReport
                ? 'Executive Management Report (Q1–Q8 Full Analysis)'
                : `Approval Memo & SAP Sign-Off (${pr?.pr_number ?? ''})`}
            </h3>
            {pr && (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {pr.status} · Audit Hash <code className="font-mono">{pr.audit_hash}</code>
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {emailSummary && (
              <button
                onClick={() => void handleCopyEmail()}
                className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-md border border-slate-300 dark:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Copied Email Brief' : 'Copy Email Brief'}
              </button>
            )}
            <button
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-md border border-slate-300 dark:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Download className="w-3.5 h-3.5" />
              Download HTML
            </button>
            <button
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-md border border-slate-300 dark:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Printer className="w-3.5 h-3.5" />
              Print / PDF
            </button>
            {memoPublished && memoUrl.startsWith('http') && (
              <a
                href={memoUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-md border border-slate-300 dark:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Open in GCS
              </a>
            )}
            {pr && (
              <button
                disabled={isSigned || signing}
                onClick={handleSign}
                className={`inline-flex items-center gap-1.5 text-xs font-medium px-3.5 py-1.5 rounded-md text-white transition ${
                  isSigned ? 'bg-emerald-700 cursor-default' : 'bg-gail-navy hover:opacity-90'
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                {isSigned ? `Approved (${pr.signed_at})` : signing ? 'Signing…' : 'Approve & Release in SAP (Demo)'}
              </button>
            )}
            <button onClick={onClose} className="p-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <iframe
          title="GAIL Executive Report Preview"
          srcDoc={memoHtml}
          className="flex-1 w-full bg-white"
        />
      </div>
    </div>
  );
}
