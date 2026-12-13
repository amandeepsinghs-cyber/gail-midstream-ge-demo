import { Mic, MicOff, Send, Square } from 'lucide-react';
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
    <div className="sticky bottom-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-t border-slate-200 dark:border-slate-700 px-4 py-3 shadow-lg">
      <div className="max-w-7xl mx-auto space-y-2">
        {/* Live transcript & tool ticker */}
        {(toolTicker || userTranscript || agentTranscript) && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {toolTicker && (
              <span className="px-2.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900/40 text-amber-900 dark:text-amber-200 font-medium">
                ⚡ {toolTicker}
              </span>
            )}
            {userTranscript && (
              <span className="px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
                You: “{userTranscript}”
              </span>
            )}
            {agentTranscript && (
              <span className="text-slate-500 dark:text-slate-400 truncate max-w-xl">
                GAIL AI: {agentTranscript}
              </span>
            )}
          </div>
        )}

        {/* Controls row */}
        <div className="flex items-center gap-3">
          {/* Voice Orb Button */}
          <button
            type="button"
            onClick={speaking ? onInterrupt : onToggleMic}
            title={speaking ? 'Tap or press Space to interrupt' : micOn ? 'Mute microphone' : 'Start Gemini Live voice'}
            className={`relative w-11 h-11 rounded-full flex items-center justify-center text-white shadow-md transition shrink-0 ${
              speaking
                ? 'bg-gail-saffron animate-pulse'
                : micOn
                  ? 'bg-gail-emerald ring-4 ring-emerald-200 dark:ring-emerald-900'
                  : 'bg-gail-navy hover:opacity-95'
            }`}
          >
            {speaking ? <Square className="w-4 h-4 fill-current" /> : micOn ? <Mic className="w-5 h-5" /> : <MicOff className="w-5 h-5" />}
          </button>

          {/* Language Pill */}
          <div className="hidden sm:flex rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden text-[11px] font-semibold shrink-0">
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
                className={`px-2 py-1.5 ${
                  language === code
                    ? 'bg-gail-navy text-white'
                    : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Typed fallback input */}
          <form onSubmit={submit} className="flex-1 flex items-center gap-2">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                voiceDegraded
                  ? 'Ask GAIL Decision Intelligence (text mode active)…'
                  : 'Speak into mic or type a question (EN / Hindi / Hinglish)…'
              }
              className="flex-1 text-sm px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-gail-navy"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 text-xs font-semibold px-4 py-2.5 rounded-xl bg-gail-navy text-white hover:opacity-95"
            >
              <Send className="w-3.5 h-3.5" />
              Ask
            </button>
          </form>

          {/* Connection status badge */}
          <span
            className={`hidden md:inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-1 rounded-full shrink-0 ${
              wsState === 'open' && !voiceDegraded
                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200'
                : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                wsState === 'open' && !voiceDegraded ? 'bg-emerald-500' : 'bg-amber-500'
              }`}
            />
            {wsState === 'open' && !voiceDegraded ? 'Gemini Live Audio' : 'Text Fallback Ready'}
          </span>
        </div>
      </div>
    </div>
  );
}
