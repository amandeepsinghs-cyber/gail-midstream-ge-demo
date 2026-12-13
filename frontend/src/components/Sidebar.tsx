import {
  CheckCircle2,
  FileText,
  Layers,
  MessageSquare,
  PanelLeftClose,
  Plus,
  Trash2,
} from 'lucide-react';
import { AnswerContract } from '../contracts/answerContract';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  screenId?: string;
  contract?: AnswerContract;
}

export interface ChatSession {
  id: string;
  title: string;
  updatedAt: string;
  messages: ChatMessage[];
}

export interface DemoStep {
  id: string;
  num: number;
  label: string;
  stage: string;
  prompt: string;
}

interface Props {
  open: boolean;
  chats: ChatSession[];
  activeChatId: string;
  steps: DemoStep[];
  visitedScreens: Set<string>;
  onClose: () => void;
  onNewChat: () => void;
  onSelectChat: (id: string) => void;
  onDeleteChat: (id: string) => void;
  onRunStep: (prompt: string) => void;
  onBuildReport: () => void;
  onShowArchitecture: () => void;
}

export function Sidebar({
  open,
  chats,
  activeChatId,
  steps,
  visitedScreens,
  onClose,
  onNewChat,
  onSelectChat,
  onDeleteChat,
  onRunStep,
  onBuildReport,
  onShowArchitecture,
}: Props) {
  if (!open) return null;

  return (
    <aside className="w-72 shrink-0 h-full bg-slate-50 dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 flex flex-col select-none">
      {/* Top: New Chat + Collapse */}
      <div className="p-3 flex items-center justify-between gap-2">
        <button
          onClick={onNewChat}
          className="flex-1 inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-medium text-slate-800 dark:text-slate-100 shadow-sm transition"
        >
          <Plus className="w-4 h-4 text-gail-navy dark:text-sky-400" />
          New chat
        </button>
        <button
          onClick={onClose}
          title="Collapse sidebar"
          className="p-2 rounded-full text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition"
        >
          <PanelLeftClose className="w-4 h-4" />
        </button>
      </div>

      {/* Scrollable Middle: Recent Chats + 8-Step Demo Flow */}
      <div className="flex-1 overflow-y-auto px-3 pb-4 space-y-5">
        {/* Recent Chats (Gemini Enterprise History) */}
        <div>
          <div className="px-2.5 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
            Recent
          </div>
          <div className="space-y-0.5">
            {chats.map((chat) => {
              const active = chat.id === activeChatId;
              return (
                <div
                  key={chat.id}
                  onClick={() => onSelectChat(chat.id)}
                  className={`group flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg cursor-pointer text-xs transition ${
                    active
                      ? 'bg-slate-200/80 dark:bg-slate-800 text-slate-900 dark:text-white font-medium'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/40 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <MessageSquare className="w-3.5 h-3.5 shrink-0 opacity-70" />
                    <span className="truncate">{chat.title}</span>
                  </div>
                  {chats.length > 1 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteChat(chat.id);
                      }}
                      title="Delete chat"
                      className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-slate-300/60 dark:hover:bg-slate-700 text-slate-500 transition"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Guided 8-Step Demo Flow */}
        <div>
          <div className="px-2.5 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
            Demo Flow (8 Steps)
          </div>
          <div className="space-y-0.5">
            {steps.map((s) => {
              const visited = visitedScreens.has(s.id);
              return (
                <button
                  key={s.id}
                  onClick={() => onRunStep(s.prompt)}
                  title={s.prompt}
                  className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-left text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-200/50 dark:hover:bg-slate-800/70 transition"
                >
                  <span className="truncate">{s.label}</span>
                  {visited ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  ) : (
                    <span className="text-[10px] text-slate-400 shrink-0">{s.stage}</span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Footer Quick Actions */}
      <div className="p-3 border-t border-slate-200 dark:border-slate-800 space-y-1">
        <button
          onClick={onBuildReport}
          className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition"
        >
          <FileText className="w-3.5 h-3.5 text-gail-navy dark:text-sky-400" />
          Build Management Report
        </button>
        <button
          onClick={onShowArchitecture}
          className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition"
        >
          <Layers className="w-3.5 h-3.5 text-gail-navy dark:text-sky-400" />
          System Architecture
        </button>
      </div>
    </aside>
  );
}
