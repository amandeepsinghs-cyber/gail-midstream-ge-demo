import { Activity, Mic, MicOff, Send, Square } from 'lucide-react';
import { FormEvent, useState } from 'react';
import { LanguageCode } from '../contracts/answerContract';
import { WsState } from '../services/websocketClient';

interface Props {
  wsState: WsState;
  voiceDegraded: boolean;
  micOn: boolean;
  speaking: boolean;
  language: LanguageCode;
  userTranscript: string;
  agentTranscript: string;
  toolTicker: string;
  onToggleMic: () => void;
  onInterrupt: () => void;
  onSendText: (text: string) => void;
  onChangeLanguage: (lang: LanguageCode) => void;
}

export function VoiceOrb({
  wsState,
  voiceDegraded,
  micOn,
  speaking,
  language,
  userTranscript,
  agentTranscript,
  toolTicker,
  onToggleMic,
  onInterrupt,
  onSendText,
  onChangeLanguage,
}: Props) {
  const [input, setInput] = useState('');

  function submit(e: FormEvent) {
    e.preventDefault();
    const q = input.trim();
    if (!q) return;
    onSendText(q);
    setInput('');
  }

  return (
    <div className="sticky bottom-0 z-30 bg-white/95 dark:bg-slate-950/95 backdrop-blur border-t border-slate-200 dark:border-slate-800 px-5 py-3">
      <div className="max-w-7xl mx-auto space-y-2">
        {(toolTicker || userTranscript || agentTranscript) && (
          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            {toolTicker && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-medium">
                <Activity className="w-3 h-3 text-gail-navy dark:text-sky-400" />
                {toolTicker}
              </span>
            )}
            {userTranscript && (
              <span className="text-slate-600 dark:text-slate-300 font-medium">
                Query: “{userTranscript}”
              </span>
            )}
            {agentTranscript && (
              <span className="text-slate-400 dark:text-slate-500 truncate max-w-xl">
                — {agentTranscript}
              </span>
            )}
          </div>
        )}

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={speaking ? onInterrupt : onToggleMic}
            title={speaking ? 'Tap or press Space to interrupt' : micOn ? 'Mute microphone' : 'Start Gemini Live voice'}
            className={`w-10 h-10 rounded-full flex items-center justify-center text-white transition shrink-0 ${
              speaking
                ? 'bg-slate-900 dark:bg-white dark:text-slate-900 ring-4 ring-slate-200 dark:ring-slate-700'
                : micOn
                  ? 'bg-emerald-700 ring-4 ring-emerald-100 dark:ring-emerald-950'
                  : 'bg-gail-navy hover:opacity-90'
            }`}
          >
            {speaking ? <Square className="w-3.5 h-3.5 fill-current" /> : micOn ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
          </button>

          <div className="hidden sm:flex rounded-md border border-slate-200 dark:border-slate-700 overflow-hidden text-[11px] font-medium shrink-0">
            {(
              [
                ['en', 'EN'],
                ['hi', 'हिं'],
                ['hi-en', 'Hinglish'],
              ] as const
            ).map(([code, label]) => (
              <button
                key={code}
                type="button"
                onClick={() => onChangeLanguage(code)}
                className={`px-2.5 py-1.5 transition ${
                  language === code
                    ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                    : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <form onSubmit={submit} className="flex-1 flex items-center gap-2">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                voiceDegraded
                  ? 'Ask GAIL Decision Intelligence…'
                  : 'Speak into microphone or type a question (EN / Hindi / Hinglish)…'
              }
              className="flex-1 text-sm px-3.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:border-gail-navy dark:focus:border-slate-400"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 text-xs font-medium px-4 py-2 rounded-md bg-gail-navy text-white hover:opacity-90 transition"
            >
              <Send className="w-3.5 h-3.5" />
              Send
            </button>
          </form>

          <span className="hidden md:inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400 shrink-0">
            <span
              className={`w-2 h-2 rounded-full ${
                wsState === 'open' && !voiceDegraded ? 'bg-emerald-500' : 'bg-amber-500'
              }`}
            />
            {wsState === 'open' && !voiceDegraded ? 'Gemini 3.8 Live' : 'Text Mode'}
          </span>
        </div>
      </div>
    </div>
  );
}
