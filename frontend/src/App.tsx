import {
  FileText,
  Layers,
  Moon,
  PanelLeftOpen,
  Shield,
  SlidersHorizontal,
  Sun,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { ApprovalMemoModal } from './components/ApprovalMemoModal';
import { CanvasPanel } from './components/CanvasPanel';
import { ChatComposer } from './components/ChatComposer';
import { ChatMessage, ChatSession, DemoStep, Sidebar } from './components/Sidebar';
import { WhatIfDrawer } from './components/WhatIfDrawer';
import { AnswerContract, LanguageCode, PersonaId, WhatIfParams } from './contracts/answerContract';
import { GailLiveClient, postTurnFallback, postWhatIf, WsState } from './services/websocketClient';

const STORY_STEPS: DemoStep[] = [
  { id: 'q1_gap', num: 1, label: '1. Winter Gap', stage: 'Data', prompt: 'What is the impact of the Qatar force majeure on our winter gas supply?' },
  { id: 'q2_position', num: 2, label: '2. Our Position', stage: 'Data', prompt: 'Check our own position: inventory, customer commitments.' },
  { id: 'q3_market', num: 3, label: '3. Live Market', stage: 'Data', prompt: 'What is gas costing today, and what does that mean for our contracts and budget?' },
  { id: 'q4_history', num: 4, label: '4. 5Y History', stage: 'Analysis', prompt: 'How have gas prices moved over the last 5 years, and what drove them?' },
  { id: 'q5_outlook', num: 5, label: '5. Analysts', stage: 'Analysis', prompt: 'What do the experts expect for 2027?' },
  { id: 'q6_montecarlo', num: 6, label: '6. Monte Carlo', stage: 'Decision', prompt: 'Run a Monte Carlo simulation to decide whether to lock in the price now or buy later against our risk limit and deadlines.' },
  { id: 'q7_approval', num: 7, label: '7. SAP Approval', stage: 'Action', prompt: 'Prepare the approval and stage it in SAP.' },
  { id: 'q8_pipeline', num: 8, label: '8. HVJ Pipeline', stage: 'Ops', prompt: 'Can the HVJ pipeline carry the extra Dahej volume?' },
];

const storageKeyFor = (persona: PersonaId) => `gail_ge_chats_v1_${persona}`;

function nowTime(): string {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function createEmptyChat(): ChatSession {
  return {
    id: `chat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: 'New chat',
    updatedAt: nowTime(),
    messages: [],
  };
}

function loadChats(persona: PersonaId): ChatSession[] {
  try {
    const raw = localStorage.getItem(storageKeyFor(persona));
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // ignore corrupt storage
  }
  return [createEmptyChat()];
}

export default function App() {
  const [darkMode, setDarkMode] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [persona, setPersona] = useState<PersonaId>('director_marketing');
  const [language, setLanguage] = useState<LanguageCode>('en');

  const [chats, setChats] = useState<ChatSession[]>(() => loadChats('director_marketing'));
  const [activeChatId, setActiveChatId] = useState<string>(() => loadChats('director_marketing')[0].id);

  const [loading, setLoading] = useState(false);
  const [whatIfOpen, setWhatIfOpen] = useState(false);
  const [memoContract, setMemoContract] = useState<AnswerContract | null>(null);

  const [wsState, setWsState] = useState<WsState>('idle');
  const [voiceDegraded, setVoiceDegraded] = useState(true);
  const [micOn, setMicOn] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [liveUserText, setLiveUserText] = useState('');
  const [liveAgentText, setLiveAgentText] = useState('');
  const [toolTicker, setToolTicker] = useState('');

  const clientRef = useRef<GailLiveClient | null>(null);
  const activeChatIdRef = useRef(activeChatId);
  const feedEndRef = useRef<HTMLDivElement>(null);
  const userBufRef = useRef('');
  const agentBufRef = useRef('');
  const turnContractEmittedRef = useRef(false);

  activeChatIdRef.current = activeChatId;

  const activeChat = chats.find((c) => c.id === activeChatId) ?? chats[0];
  const messages = activeChat?.messages ?? [];
  const visitedScreens = new Set(messages.filter((m) => m.screenId).map((m) => m.screenId!));

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  // Persist all chats per persona in localStorage (strip bulky memo_html to stay inside quota)
  useEffect(() => {
    try {
      const compact = chats.slice(0, 20).map((ch) => ({
        ...ch,
        messages: ch.messages.slice(-40).map((m) =>
          m.contract?.extra?.memo_html
            ? {
                ...m,
                contract: {
                  ...m.contract,
                  extra: { ...m.contract.extra, memo_html: '' },
                },
              }
            : m,
        ),
      }));
      localStorage.setItem(storageKeyFor(persona), JSON.stringify(compact));
    } catch {
      // ignore quota errors
    }
  }, [chats, persona]);

  // Reload persona-isolated chats when persona changes
  useEffect(() => {
    const loaded = loadChats(persona);
    setChats(loaded);
    setActiveChatId(loaded[0].id);
  }, [persona]);

  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, liveUserText, liveAgentText]);

  function mutateActiveChat(updater: (prev: ChatMessage[]) => ChatMessage[], titleHint?: string) {
    const targetId = activeChatIdRef.current;
    setChats((all) =>
      all.map((chat) => {
        if (chat.id !== targetId) return chat;
        const nextMsgs = updater(chat.messages);
        const nextTitle =
          chat.title === 'New chat' && titleHint
            ? titleHint.slice(0, 44) + (titleHint.length > 44 ? '…' : '')
            : chat.title;
        return { ...chat, title: nextTitle, updatedAt: nowTime(), messages: nextMsgs };
      }),
    );
  }

  function appendUserMessage(text: string) {
    const clean = text.trim();
    if (!clean) return;
    mutateActiveChat((prev) => {
      const last = prev[prev.length - 1];
      if (last && last.role === 'user' && last.text === clean) return prev;
      return [...prev, { id: `u-${Date.now()}-${prev.length}`, role: 'user', text: clean, timestamp: nowTime() }];
    }, clean);
  }

  function appendAssistantContract(c: AnswerContract, spokenOverride?: string) {
    const entry: ChatMessage = {
      id: `a-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      role: 'assistant',
      text: spokenOverride || c.spoken_summary || c.title,
      timestamp: nowTime(),
      screenId: c.screen_id,
      contract: c,
    };
    mutateActiveChat((prev) => [...prev, entry], c.title);
    if (c.extra?.is_management_report) {
      setMemoContract(c);
    }
  }

  function appendAssistantText(text: string) {
    const clean = text.trim();
    if (!clean) return;
    mutateActiveChat((prev) => [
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
    else if (action === 'what_if') setWhatIfOpen(value === 'open');
    else if (action === 'language' && (value === 'en' || value === 'hi' || value === 'hi-en')) setLanguage(value);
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
      const qaLog = messages.map((m) => ({ role: m.role, text: m.text, timestamp: m.timestamp }));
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

  function handleNewChat() {
    const fresh = createEmptyChat();
    setChats((prev) => [fresh, ...prev]);
    setActiveChatId(fresh.id);
  }

  function handleDeleteChat(id: string) {
    setChats((prev) => {
      const next = prev.filter((c) => c.id !== id);
      if (next.length === 0) {
        const fresh = createEmptyChat();
        setActiveChatId(fresh.id);
        return [fresh];
      }
      if (id === activeChatId) setActiveChatId(next[0].id);
      return next;
    });
  }

  function handleSignedPr(updatedPr: Record<string, any>) {
    if (!memoContract) return;
    const patched: AnswerContract = {
      ...memoContract,
      extra: { ...memoContract.extra, pr: updatedPr },
      kpis: memoContract.kpis.map((k) =>
        k.label === 'Status' ? { ...k, value: 'APPROVED (DEMO)', tone: 'good' } : k,
      ),
    };
    setMemoContract(patched);
    appendAssistantContract(patched, `Signed SAP ${updatedPr.pr_number} (${updatedPr.status}).`);
  }

  return (
    <div className="h-screen overflow-hidden flex bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Left Gemini Enterprise Sidebar (Chats + 8-Step Demo Flow) */}
      <Sidebar
        open={sidebarOpen}
        chats={chats}
        activeChatId={activeChatId}
        steps={STORY_STEPS}
        visitedScreens={visitedScreens}
        onClose={() => setSidebarOpen(false)}
        onNewChat={handleNewChat}
        onSelectChat={setActiveChatId}
        onDeleteChat={handleDeleteChat}
        onRunStep={(p) => void runQuery(p)}
        onBuildReport={() => void buildManagementReport()}
        onShowArchitecture={() => void runQuery('Show me the system architecture')}
      />

      {/* Right Main Gemini Enterprise Workspace */}
      <div className="flex-1 min-w-0 flex flex-col h-full">
        {/* Clean Gemini Enterprise Header with GAIL Logo */}
        <header className="shrink-0 h-14 px-4 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {!sidebarOpen && (
              <button
                onClick={() => setSidebarOpen(true)}
                title="Open sidebar"
                className="p-2 rounded-full text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
              >
                <PanelLeftOpen className="w-4 h-4" />
              </button>
            )}
            <img src="/gail-logo.svg" alt="GAIL" className="h-7 shrink-0" />
            <div className="h-4 w-px bg-slate-200 dark:bg-slate-800 hidden sm:block" />
            <span className="text-sm font-medium text-slate-800 dark:text-slate-100 truncate">
              GAIL Gas Supply Decision Agent
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <label className="inline-flex items-center gap-1.5 text-xs bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-2.5 py-1.5 rounded-full text-slate-700 dark:text-slate-200">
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
              className="hidden md:inline-flex items-center gap-1.5 text-xs border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 px-3 py-1.5 rounded-full font-medium transition"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              Sensitivity
            </button>

            <button
              onClick={() => void buildManagementReport()}
              className="hidden md:inline-flex items-center gap-1.5 text-xs bg-gail-navy text-white hover:opacity-90 px-3 py-1.5 rounded-full font-medium transition"
            >
              <FileText className="w-3.5 h-3.5" />
              Build Report
            </button>

            <button
              onClick={() => void runQuery('Show me the system architecture')}
              className="hidden lg:inline-flex items-center gap-1.5 text-xs border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 px-3 py-1.5 rounded-full font-medium transition"
            >
              <Layers className="w-3.5 h-3.5" />
              Architecture
            </button>

            <button
              onClick={() => setDarkMode((d) => !d)}
              className="p-2 rounded-full text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
              title="Toggle theme"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>

        {/* Centered Scrollable Gemini Enterprise Conversation Feed */}
        <main className="flex-1 overflow-y-auto px-4 py-6">
          <div className="max-w-4xl mx-auto space-y-6 pb-6">
            {messages.length === 0 && !liveUserText && !liveAgentText ? (
              <div className="pt-8 space-y-8">
                <div className="text-center space-y-3">
                  <img src="/gail-logo.svg" alt="GAIL" className="h-12 mx-auto" />
                  <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">
                    GAIL Gas Supply Decision Agent
                  </h2>
                  <p className="text-sm text-slate-500 dark:text-slate-400 max-w-xl mx-auto">
                    Joining GAIL’s internal systems with live global markets — ask by voice or pick a step below to
                    decide whether to lock in winter LNG prices now or buy later.
                  </p>
                </div>

                {/* 8 Suggested Prompt Cards (Gemini Enterprise Welcome Grid) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {STORY_STEPS.map((s) => (
                    <button
                      key={s.id}
                      onClick={() => void runQuery(s.prompt)}
                      className="text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/60 hover:bg-slate-100/80 dark:hover:bg-slate-800/80 p-4 transition"
                    >
                      <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                        <span>{s.label}</span>
                        <span>{s.stage}</span>
                      </div>
                      <p className="text-xs text-slate-700 dark:text-slate-300 mt-1.5 leading-relaxed">
                        {s.prompt}
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <>
                {messages.map((m) =>
                  m.role === 'user' ? (
                    <div key={m.id} className="flex justify-end">
                      <div className="max-w-[82%] rounded-2xl bg-slate-100 dark:bg-slate-800 px-4 py-2.5 text-sm text-slate-900 dark:text-white">
                        {m.text}
                      </div>
                    </div>
                  ) : (
                    <div key={m.id} className="flex items-start gap-3">
                      <div className="w-8 h-8 rounded-full border border-slate-200 dark:border-slate-700 bg-white flex items-center justify-center shrink-0 mt-0.5 p-1">
                        <img src="/gail-logo.svg" alt="GAIL" className="w-full h-full object-contain" />
                      </div>
                      <div className="flex-1 min-w-0 space-y-4">
                        {!m.contract ? (
                          <p className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed pt-1 whitespace-pre-wrap">
                            {m.text}
                          </p>
                        ) : (
                          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-900/40 p-5">
                            <CanvasPanel
                              contract={m.contract}
                              darkMode={darkMode}
                              stageMode={false}
                              onFollowUp={(p) => void runQuery(p)}
                              onOpenWhatIf={() => setWhatIfOpen(true)}
                              onOpenMemo={() => setMemoContract(m.contract!)}
                            />
                          </div>
                        )}
                      </div>
                    </div>
                  ),
                )}

                {/* Live streaming bubbles while voice is mid-turn */}
                {liveUserText && (
                  <div className="flex justify-end opacity-80">
                    <div className="max-w-[82%] rounded-2xl bg-slate-100 dark:bg-slate-800 px-4 py-2.5 text-sm italic text-slate-700 dark:text-slate-200">
                      {liveUserText}…
                    </div>
                  </div>
                )}
                {liveAgentText && (
                  <div className="flex items-start gap-3 opacity-85">
                    <div className="w-8 h-8 rounded-full border border-slate-200 dark:border-slate-700 bg-white flex items-center justify-center shrink-0 p-1">
                      <img src="/gail-logo.svg" alt="GAIL" className="w-full h-full object-contain" />
                    </div>
                    <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed pt-1">
                      {liveAgentText}
                    </p>
                  </div>
                )}
                {loading && !liveAgentText && (
                  <div className="flex items-center gap-3 text-xs text-slate-400">
                    <div className="w-8 h-8 rounded-full border border-slate-200 dark:border-slate-700 bg-white flex items-center justify-center shrink-0 p-1">
                      <img src="/gail-logo.svg" alt="GAIL" className="w-full h-full object-contain" />
                    </div>
                    <span>Analysing GAIL data &amp; live market…</span>
                  </div>
                )}
              </>
            )}
            <div ref={feedEndRef} />
          </div>
        </main>

        {/* Bottom Gemini Enterprise Prompt Bar with Integrated Voice */}
        <ChatComposer
          wsState={wsState}
          voiceDegraded={voiceDegraded}
          micOn={micOn}
          speaking={speaking}
          language={language}
          toolTicker={toolTicker}
          onToggleMic={() => void toggleMic()}
          onInterrupt={() => clientRef.current?.interrupt()}
          onSendText={(t) => void runQuery(t)}
          onChangeLanguage={setLanguage}
        />
      </div>

      {/* Interactive Sensitivity Drawer */}
      <WhatIfDrawer
        open={whatIfOpen}
        loading={loading}
        onClose={() => setWhatIfOpen(false)}
        onRun={(p) => void runWhatIf(p)}
      />

      {/* Inline Approval Memo / Management Report Modal */}
      <ApprovalMemoModal
        open={Boolean(memoContract)}
        pr={(memoContract?.extra?.pr as Record<string, any>) || null}
        memoHtml={String(memoContract?.extra?.memo_html || '')}
        memoUrl={String(memoContract?.extra?.memo_url || '')}
        memoPublished={Boolean(memoContract?.extra?.memo_published)}
        isManagementReport={Boolean(memoContract?.extra?.is_management_report)}
        filename={String(memoContract?.extra?.report_filename || 'GAIL_Approval_Memo.html')}
        emailSummary={String(memoContract?.extra?.email_summary || '')}
        onClose={() => setMemoContract(null)}
        onSigned={handleSignedPr}
      />
    </div>
  );
}
