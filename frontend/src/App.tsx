import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FileText,
  HelpCircle,
  MessageSquare,
  Moon,
  Presentation,
  Shield,
  SlidersHorizontal,
  Sun,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { ApprovalMemoModal } from './components/ApprovalMemoModal';
import { CanvasPanel } from './components/CanvasPanel';
import { ChatMessage, ConversationPanel } from './components/ConversationPanel';
import { VoiceOrb } from './components/VoiceOrb';
import { WhatIfDrawer } from './components/WhatIfDrawer';
import { AnswerContract, LanguageCode, PersonaId, WhatIfParams } from './contracts/answerContract';
import { GailLiveClient, postTurnFallback, postWhatIf, WsState } from './services/websocketClient';

const STORY_STEPS = [
  { id: 'q1_gap', num: 1, label: '1. Winter Gap', stage: 'Data', prompt: 'What is the impact of the Qatar force majeure on our winter gas supply?' },
  { id: 'q2_position', num: 2, label: '2. Our Position', stage: 'Data', prompt: 'Check our own position: inventory, customer commitments.' },
  { id: 'q3_market', num: 3, label: '3. Live Market', stage: 'Data', prompt: 'What is gas costing today, and what does that mean for our contracts and budget?' },
  { id: 'q4_history', num: 4, label: '4. 5Y History', stage: 'Analysis', prompt: 'How have gas prices moved over the last 5 years, and what drove them?' },
  { id: 'q5_outlook', num: 5, label: '5. Analysts', stage: 'Analysis', prompt: 'What do the experts expect for 2027?' },
  { id: 'q6_montecarlo', num: 6, label: '6. Monte Carlo', stage: 'Decision', prompt: 'Run a Monte Carlo simulation to decide whether to lock in the price now or buy later against our risk limit and deadlines.' },
  { id: 'q7_approval', num: 7, label: '7. SAP Approval', stage: 'Action', prompt: 'Prepare the approval and stage it in SAP.' },
  { id: 'q8_pipeline', num: 8, label: '8. HVJ Pipeline', stage: 'Ops', prompt: 'Can the HVJ pipeline carry the extra Dahej volume?' },
];

const storageKeyFor = (persona: PersonaId) => `gail_conv_v1_${persona}`;

function loadSavedMessages(persona: PersonaId): ChatMessage[] {
  try {
    const raw = localStorage.getItem(storageKeyFor(persona));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function nowTime(): string {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export default function App() {
  const [darkMode, setDarkMode] = useState(false);
  const [stageMode, setStageMode] = useState(() => new URLSearchParams(window.location.search).get('stage') === '1');
  const [persona, setPersona] = useState<PersonaId>('director_marketing');
  const [language, setLanguage] = useState<LanguageCode>('en');

  const [messages, setMessages] = useState<ChatMessage[]>(() => loadSavedMessages('director_marketing'));
  const [activeMsgId, setActiveMsgId] = useState<string | null>(() => {
    const saved = loadSavedMessages('director_marketing');
    for (let i = saved.length - 1; i >= 0; i--) {
      if (saved[i].contract) return saved[i].id;
    }
    return null;
  });

  const [loading, setLoading] = useState(false);
  const [whatIfOpen, setWhatIfOpen] = useState(false);
  const [memoOpen, setMemoOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(true);

  const [wsState, setWsState] = useState<WsState>('idle');
  const [voiceDegraded, setVoiceDegraded] = useState(true);
  const [micOn, setMicOn] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [liveUserText, setLiveUserText] = useState('');
  const [liveAgentText, setLiveAgentText] = useState('');
  const [toolTicker, setToolTicker] = useState('');

  const clientRef = useRef<GailLiveClient | null>(null);
  const mainScrollRef = useRef<HTMLDivElement>(null);
  const userBufRef = useRef('');
  const agentBufRef = useRef('');
  const turnContractEmittedRef = useRef(false);

  const activeMessage = messages.find((m) => m.id === activeMsgId && m.contract) ?? null;
  const current = activeMessage?.contract ?? null;
  const activeStepIdx = current ? STORY_STEPS.findIndex((s) => s.id === current.screen_id) : -1;
  const visitedScreens = new Set(messages.filter((m) => m.screenId).map((m) => m.screenId!));

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  // Persist conversation to localStorage whenever messages change (strip bulky memo_html to stay within quota)
  useEffect(() => {
    try {
      const compact = messages.slice(-60).map((m) =>
        m.contract?.extra?.memo_html
          ? {
              ...m,
              contract: {
                ...m.contract,
                extra: { ...m.contract.extra, memo_html: '' },
              },
            }
          : m,
      );
      localStorage.setItem(storageKeyFor(persona), JSON.stringify(compact));
    } catch {
      // ignore quota errors
    }
  }, [messages, persona]);

  // Load persona-isolated saved history when persona switches
  useEffect(() => {
    const saved = loadSavedMessages(persona);
    setMessages(saved);
    let lastWithContract: string | null = null;
    for (let i = saved.length - 1; i >= 0; i--) {
      if (saved[i].contract) {
        lastWithContract = saved[i].id;
        break;
      }
    }
    setActiveMsgId(lastWithContract);
  }, [persona]);

  useEffect(() => {
    mainScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  }, [activeMsgId]);

  function appendUserMessage(text: string) {
    const clean = text.trim();
    if (!clean) return;
    setMessages((prev) => {
      // Avoid duplicate consecutive identical user messages within the same turn
      const last = prev[prev.length - 1];
      if (last && last.role === 'user' && last.text === clean) return prev;
      return [...prev, { id: `u-${Date.now()}-${prev.length}`, role: 'user', text: clean, timestamp: nowTime() }];
    });
  }

  function appendAssistantContract(c: AnswerContract, spokenOverride?: string) {
    const id = `a-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const entry: ChatMessage = {
      id,
      role: 'assistant',
      text: spokenOverride || c.spoken_summary || c.title,
      timestamp: nowTime(),
      screenId: c.screen_id,
      contract: c,
    };
    setMessages((prev) => [...prev, entry]);
    setActiveMsgId(id);
    if (c.extra?.is_management_report) {
      setMemoOpen(true);
    }
  }

  function appendAssistantText(text: string) {
    const clean = text.trim();
    if (!clean) return;
    setMessages((prev) => [
      ...prev,
      { id: `a-${Date.now()}-${prev.length}`, role: 'assistant', text: clean, timestamp: nowTime() },
    ]);
  }

  function flushLiveTranscriptsOnTurnComplete() {
    const uText = userBufRef.current.trim();
    const aText = agentBufRef.current.trim();
    if (uText) appendUserMessage(uText);
    if (aText && !turnContractEmittedRef.current) {
      appendAssistantText(aText);
    }
    userBufRef.current = '';
    agentBufRef.current = '';
    turnContractEmittedRef.current = false;
    setLiveUserText('');
    setLiveAgentText('');
    setLoading(false);
    setToolTicker('');
  }

  function handleUiAction(action: string, value: string) {
    if (action === 'theme') setDarkMode(value === 'dark');
    else if (action === 'stage_mode') setStageMode(value === 'on');
    else if (action === 'what_if') setWhatIfOpen(value === 'open');
    else if (action === 'language' && (value === 'en' || value === 'hi' || value === 'hi-en')) setLanguage(value);
    else if (action === 'export' && value === 'memo_preview') setMemoOpen(true);
    else if (action === 'open_screen') {
      const step = STORY_STEPS.find((s) => s.id === value);
      if (step) void runQuery(step.prompt);
      else if (value === 'why_gemini') void runQuery('Show me the system architecture');
    }
  }

  useEffect(() => {
    const client = new GailLiveClient({
      onWsState: setWsState,
      onConnectionStatus: (st) => setVoiceDegraded(Boolean(st.degraded)),
      onUserTranscript: (t, isFinal) => {
        if (!t) return;
        userBufRef.current = userBufRef.current ? `${userBufRef.current} ${t}`.trim() : t;
        setLiveUserText(userBufRef.current);
        if (isFinal) {
          appendUserMessage(userBufRef.current);
          userBufRef.current = '';
          setLiveUserText('');
        }
      },
      onAgentTranscript: (t) => {
        if (!t) return;
        agentBufRef.current = agentBufRef.current ? `${agentBufRef.current}${t}` : t;
        setLiveAgentText(agentBufRef.current);
      },
      onToolEvent: (ev) => {
        if (ev.phase === 'start') {
          if (userBufRef.current.trim()) {
            appendUserMessage(userBufRef.current);
            userBufRef.current = '';
            setLiveUserText('');
          }
          setToolTicker(`Running ${ev.name}…`);
        } else {
          setToolTicker(`${ev.name} done (${ev.latencyMs ?? 0} ms)`);
        }
      },
      onContract: (c) => {
        turnContractEmittedRef.current = true;
        appendAssistantContract(c);
        setLoading(false);
      },
      onUiAction: handleUiAction,
      onSpeakingChange: setSpeaking,
      onTurnComplete: flushLiveTranscriptsOnTurnComplete,
    });
    clientRef.current = client;
    client.connect(persona, language);
    return () => client.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [persona, language]);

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
    appendUserMessage(prompt);
    setToolTicker('Joining GAIL data + live market…');
    if (clientRef.current?.isVoiceLive() && clientRef.current.sendText(prompt)) {
      return;
    }
    try {
      const res = await postTurnFallback(prompt, { persona, language });
      appendAssistantContract(res);
      setToolTicker('');
    } finally {
      setLoading(false);
    }
  }

  async function buildManagementReport() {
    setLoading(true);
    appendUserMessage('Build a report of this analysis so I can send it to management');
    setToolTicker('Compiling 8-section Management Report + Session Q&A…');
    try {
      const qaLog = messages.map((m) => ({
        role: m.role,
        text: m.text,
        timestamp: m.timestamp,
      }));
      const res = await fetch('/api/report/build', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ persona, qa_log: qaLog }),
      });
      if (res.ok) {
        const contract: AnswerContract = await res.json();
        appendAssistantContract(contract);
      }
      setToolTicker('');
    } finally {
      setLoading(false);
    }
  }

  async function runWhatIf(params: WhatIfParams) {
    setLoading(true);
    appendUserMessage(
      `Sensitivity: Risk limit ₹${params.risk_limit_inr_crore} Cr, Budget $${params.budget_usd_mmbtu}/MMBtu, Qatar restart ${params.qatar_restart_month}`,
    );
    setToolTicker('Running 10,000-path What-If Monte Carlo…');
    try {
      const res = await postWhatIf(params, persona);
      appendAssistantContract(res);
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
    appendAssistantContract(patched, `Signed SAP ${updatedPr.pr_number} (${updatedPr.status}).`);
  }

  function clearSession() {
    setMessages([]);
    setActiveMsgId(null);
    localStorage.removeItem(storageKeyFor(persona));
  }

  return (
    <div className="h-screen overflow-hidden flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Top Bar */}
      <header className="shrink-0 bg-white dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 px-6 py-3 flex flex-wrap items-center justify-between gap-3">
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
            onClick={() => void buildManagementReport()}
            className="inline-flex items-center gap-1.5 text-xs bg-gail-navy text-white hover:opacity-90 px-3 py-1.5 rounded-md font-medium transition"
          >
            <FileText className="w-3.5 h-3.5" />
            Build Report
          </button>

          <button
            onClick={() => setChatOpen((v) => !v)}
            className={`inline-flex items-center gap-1.5 text-xs border px-2.5 py-1.5 rounded-md font-medium transition ${
              chatOpen
                ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-slate-900 dark:border-white'
                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5" />
            Conversation ({messages.length})
          </button>

          <button
            onClick={() => void runQuery('Show me the system architecture')}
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

      {/* Guided 8-Step Demo Flow Rail with Progress & Prev/Next */}
      <nav className="shrink-0 bg-slate-50/90 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800 px-6 flex items-center justify-between gap-3">
        <div className="flex items-center gap-1 overflow-x-auto">
          {STORY_STEPS.map((s) => {
            const active = current?.screen_id === s.id;
            const visited = visitedScreens.has(s.id);
            return (
              <button
                key={s.id}
                onClick={() => void runQuery(s.prompt)}
                title={s.prompt}
                className={`inline-flex items-center gap-1.5 text-xs font-medium px-3 py-2.5 border-b-2 whitespace-nowrap transition ${
                  active
                    ? 'border-gail-navy dark:border-white text-gail-navy dark:text-white font-semibold'
                    : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {visited && <CheckCircle2 className="w-3 h-3 text-emerald-600 shrink-0" />}
                {s.label}
              </button>
            );
          })}
        </div>

        <div className="hidden lg:flex items-center gap-1.5 py-1.5 shrink-0">
          <button
            disabled={activeStepIdx <= 0}
            onClick={() => activeStepIdx > 0 && void runQuery(STORY_STEPS[activeStepIdx - 1].prompt)}
            className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <ChevronLeft className="w-3.5 h-3.5" /> Prev
          </button>
          <button
            onClick={() => {
              const nextIdx = activeStepIdx < 0 ? 0 : activeStepIdx + 1;
              if (nextIdx < STORY_STEPS.length) void runQuery(STORY_STEPS[nextIdx].prompt);
              else void buildManagementReport();
            }}
            className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded bg-gail-navy text-white hover:opacity-90"
          >
            {activeStepIdx === STORY_STEPS.length - 1 ? 'Build Report' : 'Next Step'}
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </nav>

      {/* Split Main Area: Scrollable Canvas + Persistent Live Conversation Panel */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        <main ref={mainScrollRef} className="flex-1 overflow-y-auto">
          <div className="max-w-6xl w-full mx-auto px-6 py-6 pb-16">
            {loading && !current && (
              <div className="text-center py-16 text-sm text-slate-500">Joining GAIL data and live market…</div>
            )}

            {!current ? (
              <div className="max-w-4xl mx-auto mt-4 space-y-6">
                <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-8 text-center space-y-4">
                  <p className="text-[11px] font-semibold uppercase tracking-widest text-slate-400 dark:text-slate-500">
                    Qatar LNG Force Majeure · Guided 8-Step Decision Flow
                  </p>
                  <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">
                    Lock in replacement LNG prices now, or buy later?
                  </h2>
                  <p className="text-sm text-slate-600 dark:text-slate-400 max-w-2xl mx-auto leading-relaxed">
                    Walk through all 8 decision steps by voice (Indian English, Hindi, or Hinglish) or click, with every
                    turn captured and saved in the Conversation panel on the right.
                  </p>
                  <div className="flex flex-wrap justify-center gap-3 pt-1">
                    <button
                      onClick={() => void runQuery(STORY_STEPS[0].prompt)}
                      className="px-5 py-2.5 rounded-md bg-gail-navy text-white text-xs font-medium hover:opacity-90 transition"
                    >
                      Start Guided Demo Flow (Step 1 of 8)
                    </button>
                    <button
                      onClick={() => void runQuery(STORY_STEPS[5].prompt)}
                      className="px-5 py-2.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 transition"
                    >
                      Jump to 6. Monte Carlo (Lock In Now vs. Buy Later)
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {STORY_STEPS.map((s) => (
                    <button
                      key={s.id}
                      onClick={() => void runQuery(s.prompt)}
                      className="text-left rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-gail-navy dark:hover:border-slate-500 p-4 transition"
                    >
                      <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                        <span>{s.label}</span>
                        <span>{s.stage}</span>
                      </div>
                      <p className="text-xs text-slate-700 dark:text-slate-300 mt-1.5 leading-relaxed">
                        “{s.prompt}”
                      </p>
                    </button>
                  ))}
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
          </div>
        </main>

        {/* Live Persistent Conversation Panel (Current View + Saved History) */}
        <ConversationPanel
          open={chatOpen}
          messages={messages}
          liveUserText={liveUserText}
          liveAgentText={liveAgentText}
          activeMessageId={activeMsgId}
          onSelectContract={(msg) => setActiveMsgId(msg.id)}
          onClearSession={clearSession}
          onClose={() => setChatOpen(false)}
          onBuildReport={() => void buildManagementReport()}
        />
      </div>

      {/* Bottom Voice Bar */}
      <VoiceOrb
        wsState={wsState}
        voiceDegraded={voiceDegraded}
        micOn={micOn}
        speaking={speaking}
        language={language}
        userTranscript={liveUserText}
        agentTranscript={liveAgentText}
        toolTicker={toolTicker}
        onToggleMic={() => void toggleMic()}
        onInterrupt={() => clientRef.current?.interrupt()}
        onSendText={(t) => void runQuery(t)}
        onChangeLanguage={setLanguage}
      />

      {/* Interactive Sensitivity Drawer */}
      <WhatIfDrawer
        open={whatIfOpen}
        loading={loading}
        onClose={() => setWhatIfOpen(false)}
        onRun={(p) => void runWhatIf(p)}
      />

      {/* Inline Approval Memo / Management Report Modal */}
      <ApprovalMemoModal
        open={memoOpen}
        pr={(current?.extra?.pr as Record<string, any>) || null}
        memoHtml={String(current?.extra?.memo_html || '')}
        memoUrl={String(current?.extra?.memo_url || '')}
        memoPublished={Boolean(current?.extra?.memo_published)}
        isManagementReport={Boolean(current?.extra?.is_management_report)}
        filename={String(current?.extra?.report_filename || 'GAIL_Approval_Memo.html')}
        emailSummary={String(current?.extra?.email_summary || '')}
        onClose={() => setMemoOpen(false)}
        onSigned={handleSignedPr}
      />
    </div>
  );
}
