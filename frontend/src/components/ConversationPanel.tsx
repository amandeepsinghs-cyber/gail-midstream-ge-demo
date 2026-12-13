import { BarChart3, MessageSquare, RotateCcw, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { AnswerContract } from '../contracts/answerContract';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  screenId?: string;
  contract?: AnswerContract;
}

interface Props {
  open: boolean;
  messages: ChatMessage[];
  liveUserText: string;
  liveAgentText: string;
  activeMessageId: string | null;
  onSelectContract: (msg: ChatMessage) => void;
  onClearSession: () => void;
  onClose: () => void;
  onBuildReport: () => void;
}

export function ConversationPanel({
  open,
  messages,
  liveUserText,
  liveAgentText,
  activeMessageId,
  onSelectContract,
  onClearSession,
  onClose,
  onBuildReport,
}: Props) {
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, liveUserText, liveAgentText]);

  if (!open) return null;

  return (
    <aside className="w-80 xl:w-96 shrink-0 border-l border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col h-full">
      <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <MessageSquare className="w-4 h-4 text-gail-navy dark:text-sky-400" />
          <div>
            <h3 className="text-xs font-semibold text-slate-900 dark:text-white">
              Conversation &amp; History ({messages.length})
            </h3>
            <p className="text-[10px] text-slate-500 dark:text-slate-400">
              Saved automatically · Click any card to revisit
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={onClearSession}
            title="Clear saved conversation history"
            className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={onClose}
            title="Hide conversation panel"
            className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Scrollable Conversation Thread */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {messages.length === 0 && !liveUserText && !liveAgentText && (
          <div className="text-xs text-slate-500 dark:text-slate-400 text-center py-8 px-3 leading-relaxed">
            Every spoken and typed question in your session is captured here and saved automatically across refreshes.
          </div>
        )}

        {messages.map((m) => {
          const isUser = m.role === 'user';
          const isActive = m.id === activeMessageId;
          return (
            <div key={m.id} className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}>
              <div
                className={`max-w-[92%] rounded-lg px-3.5 py-2.5 text-xs leading-relaxed border ${
                  isUser
                    ? 'bg-gail-navy text-white border-gail-navy'
                    : isActive
                      ? 'bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 border-gail-navy/60 dark:border-sky-500/60'
                      : 'bg-slate-50/70 dark:bg-slate-800/50 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                }`}
              >
                <p className="whitespace-pre-wrap">{m.text}</p>
                {m.contract && (
                  <button
                    onClick={() => onSelectContract(m)}
                    className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-gail-navy dark:text-sky-400 hover:underline"
                  >
                    <BarChart3 className="w-3 h-3" />
                    View: {m.contract.title}
                  </button>
                )}
              </div>
              <span className="text-[10px] text-slate-400 mt-1 px-1 tabular-nums">
                {isUser ? 'You' : 'GAIL AI'} · {m.timestamp}
              </span>
            </div>
          );
        })}

        {/* Live streaming bubbles while mid-turn */}
        {liveUserText && (
          <div className="flex flex-col items-end opacity-80">
            <div className="max-w-[92%] rounded-lg px-3.5 py-2 text-xs bg-gail-navy/80 text-white italic">
              {liveUserText}…
            </div>
            <span className="text-[10px] text-slate-400 mt-0.5">Listening…</span>
          </div>
        )}
        {liveAgentText && (
          <div className="flex flex-col items-start opacity-85">
            <div className="max-w-[92%] rounded-lg px-3.5 py-2 text-xs bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700">
              {liveAgentText}
            </div>
            <span className="text-[10px] text-slate-400 mt-0.5">Speaking…</span>
          </div>
        )}
        <div ref={endRef} />
      </div>

      <div className="p-3 border-t border-slate-200 dark:border-slate-800">
        <button
          onClick={onBuildReport}
          className="w-full py-2 rounded-md bg-gail-navy text-white text-xs font-medium hover:opacity-90 transition"
        >
          Build Management Report (Includes Q&amp;A Log)
        </button>
      </div>
    </aside>
  );
}
