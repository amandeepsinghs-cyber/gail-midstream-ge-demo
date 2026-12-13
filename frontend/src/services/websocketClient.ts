/**
 * Single-origin real-time WebSocket + Web Audio + REST fallback client (Yukti pattern).
 * - WS /ws/live: 16 kHz PCM16 mic in -> 24 kHz PCM audio out + AnswerContract + ui_action
 * - Proactive renewal (refreshIfOld at 50 min) before Cloud Run request timeout
 * - Seamless REST fallback (/api/turn, /api/what-if)
 */

import { AnswerContract, LanguageCode, PersonaId, WhatIfParams } from '../contracts/answerContract';
import { BargeInDetector, micGateOpen, PLAYBACK_TAIL_MS } from './voiceGate';

export type WsState = 'idle' | 'connecting' | 'open' | 'closed' | 'error';

export interface LiveEventHandlers {
  onWsState?: (state: WsState) => void;
  onConnectionStatus?: (status: { ready: boolean; degraded?: boolean; reason?: string; model?: string; voice?: string }) => void;
  onUserTranscript?: (text: string, isFinal: boolean) => void;
  onAgentTranscript?: (text: string, isFinal: boolean) => void;
  onToolEvent?: (ev: { phase: 'start' | 'done'; name: string; latencyMs?: number }) => void;
  onContract?: (contract: AnswerContract) => void;
  onUiAction?: (action: string, value: string) => void;
  onTurnComplete?: () => void;
  onSpeakingChange?: (speaking: boolean) => void;
}

export async function postTurnFallback(
  query: string,
  opts: { sessionId?: string; persona?: PersonaId; language?: LanguageCode } = {},
): Promise<AnswerContract> {
  const res = await fetch('/api/turn', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      query,
      session_id: opts.sessionId ?? 'default',
      persona: opts.persona ?? 'director_marketing',
      language: opts.language ?? 'en',
    }),
  });
  if (!res.ok) throw new Error(`Turn API failed (${res.status})`);
  return res.json();
}

export async function postWhatIf(params: WhatIfParams, persona: PersonaId): Promise<AnswerContract> {
  const res = await fetch('/api/what-if', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...params, persona }),
  });
  if (!res.ok) throw new Error(`What-If API failed (${res.status})`);
  return res.json();
}

export class GailLiveClient {
  private ws: WebSocket | null = null;
  private openedAt = 0;
  private state: WsState = 'idle';
  private sessionId = `gail-${Date.now()}`;
  private persona: PersonaId = 'director_marketing';
  private language: LanguageCode = 'en';
  private voiceDegraded = false;

  // Audio capture & playback state
  private audioCtx: AudioContext | null = null;
  private mediaStream: MediaStream | null = null;
  private processor: ScriptProcessorNode | null = null;
  private micActive = false;
  private playing = false;
  private tailUntilMs = 0;
  private bargeOpen = false;
  private nextPlayTime = 0;
  private activeSources: AudioBufferSourceNode[] = [];
  private bargeDetector = new BargeInDetector();

  constructor(private readonly handlers: LiveEventHandlers) {}

  public isVoiceLive(): boolean {
    return this.state === 'open' && !this.voiceDegraded;
  }

  public connect(persona: PersonaId, language: LanguageCode): void {
    this.persona = persona;
    this.language = language;
    this.disconnect();
    this.setState('connecting');
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${window.location.host}/ws/live?session_id=${encodeURIComponent(this.sessionId)}&persona=${persona}&language=${language}`;
    const ws = new WebSocket(url);
    this.ws = ws;

    ws.onopen = () => {
      this.openedAt = Date.now();
      this.setState('open');
    };
    ws.onclose = () => {
      this.setState('closed');
    };
    ws.onerror = () => {
      this.setState('error');
    };
    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        this.handleMessage(msg);
      } catch {
        // ignore malformed frames
      }
    };
  }

  public disconnect(): void {
    this.stopMic();
    this.stopPlayback();
    if (this.ws) {
      this.ws.onopen = null;
      this.ws.onclose = null;
      this.ws.onerror = null;
      this.ws.onmessage = null;
      this.ws.close();
      this.ws = null;
    }
    this.setState('idle');
  }

  public refreshIfOld(maxAgeMs = 50 * 60 * 1000): boolean {
    if (!this.ws || this.state !== 'open' || Date.now() - this.openedAt < maxAgeMs) return false;
    this.connect(this.persona, this.language);
    return true;
  }

  public sendText(text: string): boolean {
    if (!this.ws || this.state !== 'open') return false;
    this.ws.send(JSON.stringify({ type: 'text', text }));
    return true;
  }

  public interrupt(): void {
    this.stopPlayback();
    this.bargeOpen = true;
    if (this.ws && this.state === 'open') {
      this.ws.send(JSON.stringify({ type: 'interrupt' }));
    }
  }

  public async startMic(): Promise<boolean> {
    if (this.micActive) return true;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { sampleRate: 16000, channelCount: 1, echoCancellation: true, noiseSuppression: true },
      });
      const ctx = new AudioContext({ sampleRate: 16000 });
      const src = ctx.createMediaStreamSource(stream);
      const proc = ctx.createScriptProcessor(2048, 1, 1);

      proc.onaudioprocess = (e) => {
        if (!this.micActive || !this.ws || this.state !== 'open') return;
        const input = e.inputBuffer.getChannelData(0);
        let sumSq = 0;
        for (let i = 0; i < input.length; i++) sumSq += input[i] * input[i];
        const micLevel = Math.min(1, Math.sqrt(Math.sqrt(sumSq / input.length)));

        if (this.playing && this.bargeDetector.update(micLevel, 0.5, true, 128)) {
          this.interrupt();
        }
        if (!micGateOpen({ playing: this.playing, nowMs: Date.now(), tailUntilMs: this.tailUntilMs, bargeOpen: this.bargeOpen })) {
          return;
        }

        const pcm16 = new Int16Array(input.length);
        for (let i = 0; i < input.length; i++) {
          const s = Math.max(-1, Math.min(1, input[i]));
          pcm16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
        }
        const bytes = new Uint8Array(pcm16.buffer);
        let bin = '';
        for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
        this.ws.send(JSON.stringify({ type: 'audio', data: btoa(bin) }));
      };

      src.connect(proc);
      proc.connect(ctx.destination);
      this.mediaStream = stream;
      this.audioCtx = ctx;
      this.processor = proc;
      this.micActive = true;
      return true;
    } catch {
      return false;
    }
  }

  public stopMic(): void {
    this.micActive = false;
    this.processor?.disconnect();
    this.processor = null;
    this.mediaStream?.getTracks().forEach((t) => t.stop());
    this.mediaStream = null;
  }

  private playPcm24k(b64: string): void {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const view = new DataView(bytes.buffer);
    const samples = new Float32Array(bytes.length / 2);
    for (let i = 0; i < samples.length; i++) {
      samples[i] = view.getInt16(i * 2, true) / 32768;
    }

    if (!this.audioCtx) this.audioCtx = new AudioContext({ sampleRate: 24000 });
    const buf = this.audioCtx.createBuffer(1, samples.length, 24000);
    buf.getChannelData(0).set(samples);
    const src = this.audioCtx.createBufferSource();
    src.buffer = buf;
    src.connect(this.audioCtx.destination);

    const startAt = Math.max(this.audioCtx.currentTime, this.nextPlayTime);
    src.start(startAt);
    this.nextPlayTime = startAt + buf.duration;
    this.playing = true;
    this.bargeOpen = false;
    this.handlers.onSpeakingChange?.(true);
    this.activeSources.push(src);

    src.onended = () => {
      this.activeSources = this.activeSources.filter((s) => s !== src);
      if (this.activeSources.length === 0) {
        this.playing = false;
        this.tailUntilMs = Date.now() + PLAYBACK_TAIL_MS;
        this.handlers.onSpeakingChange?.(false);
      }
    };
  }

  private stopPlayback(): void {
    for (const s of this.activeSources) {
      try {
        s.stop();
      } catch {
        // ignore
      }
    }
    this.activeSources = [];
    this.playing = false;
    this.nextPlayTime = 0;
    this.handlers.onSpeakingChange?.(false);
  }

  private setState(s: WsState): void {
    this.state = s;
    this.handlers.onWsState?.(s);
  }

  private handleMessage(msg: any): void {
    switch (msg.type) {
      case 'connection_status':
        this.voiceDegraded = Boolean(msg.degraded);
        this.handlers.onConnectionStatus?.(msg);
        break;
      case 'user_transcript':
        this.handlers.onUserTranscript?.(msg.text, Boolean(msg.is_final));
        break;
      case 'agent_transcript':
        this.handlers.onAgentTranscript?.(msg.text, Boolean(msg.is_final));
        break;
      case 'tool_call_start':
        this.handlers.onToolEvent?.({ phase: 'start', name: msg.name });
        break;
      case 'tool_call_done':
        this.handlers.onToolEvent?.({ phase: 'done', name: msg.name, latencyMs: msg.latency_ms });
        break;
      case 'contract':
        this.handlers.onContract?.(msg.payload);
        break;
      case 'ui_action':
        this.handlers.onUiAction?.(msg.action, msg.value);
        break;
      case 'audio_chunk':
        if (msg.data) this.playPcm24k(msg.data);
        break;
      case 'interrupted':
        this.stopPlayback();
        break;
      case 'turn_complete':
        this.refreshIfOld();
        this.handlers.onTurnComplete?.();
        break;
    }
  }
}
