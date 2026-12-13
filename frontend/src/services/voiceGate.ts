/**
 * Voice half-duplex gate + deliberate barge-in detector (ported from Yukti IOCL).
 * Prevents laptop speaker echo from self-interrupting Gemini Live server VAD while
 * allowing deliberate interruption via orb tap, Spacebar, or sustained louder speech.
 */

export const PLAYBACK_TAIL_MS = 300;

export interface GateInput {
  playing: boolean;
  nowMs: number;
  tailUntilMs: number;
  bargeOpen: boolean;
}

export function micGateOpen(g: GateInput): boolean {
  if (g.bargeOpen) return true;
  if (g.playing) return false;
  return g.nowMs >= g.tailUntilMs;
}

export class BargeInDetector {
  private echoFloor: number;
  private ticks: { mic: number; out: number; loud: boolean }[] = [];
  private loudRunMs = 0;

  constructor(
    private readonly windowMs = 500,
    private readonly minLoudFrac = 0.85,
    private readonly maxDipMs = 100,
    private readonly maxEchoCorr = 0.8,
    private readonly absMin = 0.6,
    private readonly margin = 0.25,
    private readonly playBase = 0.45,
    private readonly playGain = 0.4,
    initialEchoFloor = 0.3,
  ) {
    this.echoFloor = initialEchoFloor;
  }

  threshold(outputLevel = 0): number {
    return Math.min(
      0.98,
      Math.max(this.absMin, this.echoFloor + this.margin, this.playBase + this.playGain * outputLevel),
    );
  }

  update(micLevel: number, outputLevel: number, playing: boolean, dtMs: number): boolean {
    if (!playing) {
      this.reset();
      return false;
    }
    const loud = micLevel > this.threshold(outputLevel);
    if (!loud) this.echoFloor = this.echoFloor * 0.9 + micLevel * 0.1;
    const n = Math.max(1, Math.round(this.windowMs / dtMs));
    this.ticks.push({ mic: micLevel, out: outputLevel, loud });
    if (this.ticks.length > n) this.ticks.shift();

    if (loud) {
      this.loudRunMs += dtMs;
    } else {
      let dipMs = 0;
      for (let i = this.ticks.length - 1; i >= 0 && !this.ticks[i].loud; i--) dipMs += dtMs;
      if (dipMs > this.maxDipMs) this.loudRunMs = 0;
    }

    if (this.ticks.length < n) return false;
    const loudN = this.ticks.filter((t) => t.loud).length;
    if (loudN / n < this.minLoudFrac) return false;

    let run = 0;
    for (const t of this.ticks) {
      run = t.loud ? 0 : run + dtMs;
      if (run > this.maxDipMs) return false;
    }
    if (this.loudRunMs < this.windowMs * this.minLoudFrac) return false;
    if (this.echoCorrelated()) return false;

    this.reset();
    return true;
  }

  private echoCorrelated(): boolean {
    const xs = this.ticks.map((t) => t.out);
    const ys = this.ticks.map((t) => t.mic);
    const mean = (arr: number[]) => arr.reduce((a, b) => a + b, 0) / arr.length;
    const mx = mean(xs);
    const my = mean(ys);
    let num = 0;
    let dx = 0;
    let dy = 0;
    for (let i = 0; i < xs.length; i++) {
      const a = xs[i] - mx;
      const b = ys[i] - my;
      num += a * b;
      dx += a * a;
      dy += b * b;
    }
    if (dx < 1e-6 || dy < 1e-6) return false;
    return num / Math.sqrt(dx * dy) >= this.maxEchoCorr;
  }

  reset(): void {
    this.ticks = [];
    this.loudRunMs = 0;
  }
}
