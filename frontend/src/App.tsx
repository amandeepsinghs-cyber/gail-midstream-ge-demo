import { HelpCircle, Moon, Presentation, Shield, SlidersHorizontal, Sun } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { ApprovalMemoModal } from './components/ApprovalMemoModal';
import { CanvasPanel } from './components/CanvasPanel';
import { VoiceOrb } from './components/VoiceOrb';
import { WhatIfDrawer } from './components/WhatIfDrawer';
import { AnswerContract, LanguageCode, PersonaId, WhatIfParams } from './contracts/answerContract';
import { GailLiveClient, postTurnFallback, postWhatIf, WsState } from './services/websocketClient';

const STORY_STEPS = [
  { id: 'q1_gap', label: '1. Winter Gap', stage: 'Data', prompt: 'What is the impact of the Qatar force majeure on our winter gas supply?' },
  { id: 'q2_position', label: '2. Our Position', stage: 'Data', prompt: 'Check our own position: inventory, customer commitments.' },
  { id: 'q3_market', label: '3. Live Market', stage: 'Data', prompt: 'What is gas costing today, and what does that mean for our contracts and budget?' },
  { id: 'q4_history', label: '4. 5Y History', stage: 'Analysis', prompt: 'How have gas prices moved over the last 5 years, and what drove them?' },
  { id: 'q5_outlook', label: '5. Analysts', stage: 'Analysis', prompt: 'What do the experts expect for 2027?' },
  { id: 'q6_montecarlo', label: '6. Monte Carlo', stage: 'Decision', prompt: 'Run a Monte Carlo simulation of winter prices and test three options against our risk limit and deadlines.' },
  { id: 'q7_approval', label: '7. SAP Approval', stage: 'Action', prompt: 'Prepare the approval and stage it in SAP.' },
  { id: 'q8_pipeline', label: '8. HVJ Pipeline', stage: 'Ops', prompt: 'Can the HVJ pipeline carry the extra Dahej volume?' },
];

export default function App() {
  const [darkMode, setDarkMode] = useState(false);
  const [stageMode, setStageMode] = useState(() => new URLSearchParams(window.location.search).get('stage') === '1');
  const [persona, setPersona] = useState<PersonaId>('director_marketing');
  const [language, setLanguage] = useState<LanguageCode>('en');

  const [history, setHistory] = useState<AnswerContract[]>([]);
  const [histIdx, setHistIdx] = useState(-1);
  const [loading, setLoading] = useState(false);
  const [whatIfOpen, setWhatIfOpen] = useState(false);
  const [memoOpen, setMemoOpen] = useState(false);

  const [wsState, setWsState] = useState<WsState>('idle');
  const [voiceDegraded, setVoiceDegraded] = useState(true);
  const [micOn, setMicOn] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [userTranscript, setUserTranscript] = useState('');
  const [agentTranscript, setAgentTranscript] = useState('');
  const [toolTicker, setToolTicker] = useState('');

  const clientRef = useRef<GailLiveClient | null>(null);
  const current = histIdx >= 0 ? history[histIdx] : null;

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  function pushContract(c: AnswerContract) {
    setHistory((prev) => {
      const next = [...prev.slice(0, histIdx + 1), c];
      setHistIdx(next.length - 1);
      return next;
    });
  }

  function handleUiAction(action: string, value: string) {
    if (action === 'theme') setDarkMode(value === 'dark');
    else if (action === 'stage_mode') setStageMode(value === 'on');
    else if (action === 'what_if') setWhatIfOpen(value === 'open');
    else if (action === 'language' && (value === 'en' || value === 'hi' || value === 'hi-en')) setLanguage(value);
    else if (action === 'export' && value === 'memo_preview') setMemoOpen(true);
    else if (action === 'history') {
      if (value === 'back') setHistIdx((i) => Math.max(0, i - 1));
      if (value === 'forward') setHistIdx((i) => Math.min(history.length - 1, i + 1));
    } else if (action === 'open_screen') {
      const step = STORY_STEPS.find((s) => s.id === value);
      if (step) void runQuery(step.prompt);
      else if (value === 'why_gemini') void runQuery('Why do we need Google Cloud for this?');
    }
  }

  useEffect(() => {
    const client = new GailLiveClient({
      onWsState: setWsState,
      onConnectionStatus: (st) => setVoiceDegraded(Boolean(st.degraded)),
      onUserTranscript: (t) => setUserTranscript(t),
      onAgentTranscript: (t) => setAgentTranscript(t),
      onToolEvent: (ev) => {
        if (ev.phase === 'start') setToolTicker(`Running ${ev.name}…`);
        else setToolTicker(`${ev.name} done (${ev.latencyMs ?? 0} ms)`);
      },
      onContract: (c) => {
        pushContract(c);
        setLoading(false);
      },
      onUiAction: handleUiAction,
      onSpeakingChange: setSpeaking,
      onTurnComplete: () => setLoading(false),
    });
    clientRef.current = client;
    client.connect(persona, language);
    return () => client.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [persona, language]);

  // Spacebar deliberate barge-in when speaking
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Space' && speaking && document.activeElement?.tagName !== 'INPUT') {
        e.preventDefault();
        clientRef.current?.interrupt();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [speaking]);

  async function runQuery(prompt: string) {
    setLoading(true);
    setUserTranscript(prompt);
    setToolTicker('Joining GAIL data + live market…');
    // When Gemini Live voice is active, send over /ws/live so the agent updates the canvas AND speaks aloud.
    if (clientRef.current?.isVoiceLive() && clientRef.current.sendText(prompt)) {
      return;
    }
    try {
      const res = await postTurnFallback(prompt, { persona, language });
      pushContract(res);
      setAgentTranscript(res.spoken_summary);
      setToolTicker('');
    } finally {
      setLoading(false);
    }
  }

  async function runWhatIf(params: WhatIfParams) {
    setLoading(true);
    setToolTicker('Running 10,000-path What-If Monte Carlo…');
    try {
      const res = await postWhatIf(params, persona);
      pushContract(res);
      setToolTicker('');
    } finally {
      setLoading(false);
    }
  }

  async function toggleMic() {
    const client = clientRef.current;
    if (!client) return;
    if (micOn) {
      client.stopMic();
      setMicOn(false);
    } else {
      const ok = await client.startMic();
      setMicOn(ok);
    }
  }

  function handleSignedPr(updatedPr: Record<string, any>) {
    if (!current) return;
    const patched: AnswerContract = {
      ...current,
      extra: { ...current.extra, pr: updatedPr },
      kpis: current.kpis.map((k) =>
        k.label === 'Status' ? { ...k, value: 'APPROVED (DEMO)', tone: 'good' } : k,
      ),
    };
    pushContract(patched);
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Top Bar */}
      <header className="bg-white dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 px-6 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3.5">
          <img src="/gail-logo.svg" alt="GAIL" className="h-7" />
          <div className="h-5 w-px bg-slate-200 dark:bg-slate-800" />
          <div>
            <h1 className="text-sm font-semibold tracking-tight text-slate-900 dark:text-white leading-tight">
              GAIL Gas Supply Decision Intelligence
            </h1>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Winter LNG Procurement · Internal Systems + Live Market
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* RBAC Persona Switcher */}
          <label className="inline-flex items-center gap-1.5 text-xs bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-2.5 py-1.5 rounded-md text-slate-700 dark:text-slate-200">
            <Shield className="w-3.5 h-3.5 text-slate-500" />
            <select
              value={persona}
              onChange={(e) => setPersona(e.target.value as PersonaId)}
              className="bg-transparent text-xs font-medium focus:outline-none"
            >
              <option value="director_marketing" className="text-slate-900">Director (Marketing)</option>
              <option value="lng_portfolio_head" className="text-slate-900">Head, LNG Portfolio</option>
              <option value="control_room_engineer" className="text-slate-900">Control Room Engineer (RBAC)</option>
            </select>
          </label>

          <button
            onClick={() => setWhatIfOpen(true)}
            className="inline-flex items-center gap-1.5 text-xs border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 px-2.5 py-1.5 rounded-md font-medium text-slate-700 dark:text-slate-200 transition"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            Sensitivity
          </button>

          <button
            onClick={() => void runQuery('Why do we need Google Cloud for this?')}
            className="inline-flex items-center gap-1.5 text-xs border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 px-2.5 py-1.5 rounded-md font-medium text-slate-700 dark:text-slate-200 transition"
          >
            <HelpCircle className="w-3.5 h-3.5" />
            Architecture
          </button>

          <button
            onClick={() => setStageMode((s) => !s)}
            className={`inline-flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-md font-medium border transition ${
              stageMode
                ? 'bg-gail-navy text-white border-gail-navy'
                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <Presentation className="w-3.5 h-3.5" />
            Stage
          </button>

          <button
            onClick={() => setDarkMode((d) => !d)}
            className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
            title="Toggle Dark / Light Theme"
          >
            {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
          </button>
        </div>
      </header>

      {/* 7-Step Executive Storyboard Rail */}
      <nav className="bg-slate-50/80 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 px-6 flex items-center gap-1 overflow-x-auto">
        {STORY_STEPS.map((s) => {
          const active = current?.screen_id === s.id;
          return (
            <button
              key={s.id}
              onClick={() => void runQuery(s.prompt)}
              className={`text-xs font-medium px-3 py-2.5 border-b-2 whitespace-nowrap transition ${
                active
                  ? 'border-gail-navy dark:border-white text-gail-navy dark:text-white font-semibold'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {s.label}
            </button>
          );
        })}
      </nav>

      {/* Main Executive Canvas */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-5 py-6">
        {loading && !current && (
          <div className="text-center py-16 text-sm text-slate-500">Joining GAIL data and live market…</div>
        )}

        {!current ? (
          <div className="max-w-3xl mx-auto mt-10 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-10 text-center space-y-5">
            <p className="text-[11px] font-semibold uppercase tracking-widest text-slate-400 dark:text-slate-500">
              Qatar LNG Force Majeure · Winter Procurement Decision
            </p>
            <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">
              Lock in replacement LNG cargoes now, or wait?
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 max-w-xl mx-auto leading-relaxed">
              Speak into the microphone below (Indian English, Hindi, or Hinglish) or select a step above to join
              GAIL’s contract book, Dahej inventory, and SAP budget with live gas futures and a 10,000-path Monte Carlo
              simulation.
            </p>
            <div className="flex flex-wrap justify-center gap-3 pt-2">
              <button
                onClick={() => void runQuery(STORY_STEPS[0].prompt)}
                className="px-5 py-2.5 rounded-md bg-gail-navy text-white text-xs font-medium hover:opacity-90 transition"
              >
                Begin Brief: 1. Winter Supply Gap
              </button>
              <button
                onClick={() => void runQuery(STORY_STEPS[5].prompt)}
                className="px-5 py-2.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 transition"
              >
                Jump to 6. Monte Carlo Decision
              </button>
            </div>
          </div>
        ) : (
          <CanvasPanel
            contract={current}
            darkMode={darkMode}
            stageMode={stageMode}
            onFollowUp={(p) => void runQuery(p)}
            onOpenWhatIf={() => setWhatIfOpen(true)}
            onOpenMemo={() => setMemoOpen(true)}
          />
        )}
      </main>

      {/* Bottom Yukti-Style Voice Orb & Typed Bar */}
      <VoiceOrb
        wsState={wsState}
        voiceDegraded={voiceDegraded}
        micOn={micOn}
        speaking={speaking}
        language={language}
        userTranscript={userTranscript}
        agentTranscript={agentTranscript}
        toolTicker={toolTicker}
        onToggleMic={() => void toggleMic()}
        onInterrupt={() => clientRef.current?.interrupt()}
        onSendText={(t) => void runQuery(t)}
        onChangeLanguage={setLanguage}
      />

      {/* Interactive What-If Drawer */}
      <WhatIfDrawer
        open={whatIfOpen}
        loading={loading}
        onClose={() => setWhatIfOpen(false)}
        onRun={(p) => void runWhatIf(p)}
      />

      {/* Inline Approval Memo & SAP Sign-Off Modal */}
      <ApprovalMemoModal
        open={memoOpen}
        pr={(current?.extra?.pr as Record<string, any>) || null}
        memoHtml={String(current?.extra?.memo_html || '')}
        memoUrl={String(current?.extra?.memo_url || '')}
        memoPublished={Boolean(current?.extra?.memo_published)}
        onClose={() => setMemoOpen(false)}
        onSigned={handleSignedPr}
      />
    </div>
  );
}
