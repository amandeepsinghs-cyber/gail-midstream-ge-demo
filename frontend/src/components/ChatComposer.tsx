import { Activity, ArrowUp, Mic, MicOff, Square } from 'lucide-react';
import { FormEvent, useState } from 'react';
import { LanguageCode } from '../contracts/answerContract';
import { WsState } from '../services/websocketClient';

interface Props {
  wsState: WsState;
  voiceDegraded: boolean;
  micOn: boolean;
  speaking: boolean;
  language: LanguageCode;
  toolTicker: string;
  onToggleMic: () => void;
  onInterrupt: () => void;
  onSendText: (text: string) => void;
  onChangeLanguage: (lang: LanguageCode) => void;
}

export function ChatComposer({
  wsState,
  voiceDegraded,
  micOn,
  speaking,
  language,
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
    <div className="shrink-0 bg-gradient-to-t from-white via-white to-white/80 dark:from-slate-950 dark:via-slate-950 dark:to-slate-950/80 px-4 pt-2 pb-3">
      <div className="max-w-4xl mx-auto space-y-1.5">
        {toolTicker && (
          <div className="flex items-center gap-1.5 px-3 text-xs text-slate-500 dark:text-slate-400">
            <Activity className="w-3.5 h-3.5 text-gail-navy dark:text-sky-400 animate-pulse" />
            <span>{toolTicker}</span>
          </div>
        )}

        {/* Gemini Enterprise Floating Rounded Prompt Bar with Integrated Voice */}
        <form
          onSubmit={submit}
          className="flex items-center gap-2 rounded-3xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 shadow-sm focus-within:border-gail-navy dark:focus-within:border-slate-500 transition"
        >
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              micOn
                ? 'Listening… speak in English, Hindi, or Hinglish, or type here'
                : 'Ask GAIL Gas Supply Decision Agent…'
            }
            className="flex-1 bg-transparent text-sm px-2 py-1 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none"
          />

          {/* Compact Language Switcher */}
          <div className="hidden sm:flex items-center rounded-full bg-slate-100 dark:bg-slate-800 p-0.5 text-[11px] font-medium">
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
                className={`px-2 py-1 rounded-full transition ${
                  language === code
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Integrated Voice Orb Button */}
          <button
            type="button"
            onClick={speaking ? onInterrupt : onToggleMic}
            title={
              speaking
                ? 'Stop speaking (or press Space)'
                : micOn
                  ? 'Mute microphone'
                  : 'Talk with Gemini 3.8 Live Voice'
            }
            className={`w-9 h-9 rounded-full flex items-center justify-center transition shrink-0 ${
              speaking
                ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 ring-4 ring-slate-200 dark:ring-slate-700'
                : micOn
                  ? 'bg-emerald-600 text-white ring-4 ring-emerald-100 dark:ring-emerald-950'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            {speaking ? (
              <Square className="w-3.5 h-3.5 fill-current" />
            ) : micOn ? (
              <Mic className="w-4 h-4" />
            ) : (
              <MicOff className="w-4 h-4" />
            )}
          </button>

          {/* Send Button */}
          <button
            type="submit"
            disabled={!input.trim()}
            className="w-9 h-9 rounded-full flex items-center justify-center bg-gail-navy text-white disabled:opacity-30 hover:opacity-90 transition shrink-0"
            title="Send message"
          >
            <ArrowUp className="w-4 h-4" />
          </button>
        </form>

        <div className="flex items-center justify-between px-3 text-[11px] text-slate-400 dark:text-slate-500">
          <span>GAIL figures are sample data; market prices &amp; news are live.</span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                wsState === 'open' && !voiceDegraded ? 'bg-emerald-500' : 'bg-amber-500'
              }`}
            />
            {wsState === 'open' && !voiceDegraded ? 'Gemini 3.8 Live Voice Ready' : 'Text Mode'}
          </span>
        </div>
      </div>
    </div>
  );
}
