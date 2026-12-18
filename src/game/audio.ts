import type { SfxEvent } from "./types";

class SoundEngine {
  private ctx: AudioContext | null = null;
  public muted = false;

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (typeof window === "undefined") return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playTone(
    freqStart: number,
    freqEnd: number,
    duration: number,
    type: OscillatorType = "triangle",
    gainPeak = 0.14,
    delay = 0,
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), t + duration);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(gainPeak, t + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  private playNoise(duration: number, filterFreq: number, gainPeak = 0.14, delay = 0): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const len = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(filterFreq, t);
    filter.Q.value = 1.4;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(gainPeak, t + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(t);
    src.stop(t + duration + 0.02);
  }

  public play(ev: SfxEvent): void {
    switch (ev) {
      case "oink":
        this.playTone(230, 340, 0.09, "sawtooth", 0.08);
        this.playTone(320, 210, 0.11, "sawtooth", 0.08, 0.08);
        break;
      case "gather":
        this.playTone(380, 520, 0.07, "triangle", 0.09);
        break;
      case "repair":
        this.playTone(540, 310, 0.06, "square", 0.07);
        this.playTone(620, 440, 0.08, "triangle", 0.08, 0.06);
        break;
      case "build":
        this.playTone(260, 390, 0.09, "triangle", 0.12);
        this.playTone(390, 580, 0.12, "triangle", 0.12, 0.08);
        break;
      case "upgrade":
        this.playTone(330, 440, 0.12, "triangle", 0.14, 0);
        this.playTone(440, 554, 0.12, "triangle", 0.14, 0.1);
        this.playTone(554, 660, 0.22, "triangle", 0.16, 0.2);
        break;
      case "howl":
        this.playTone(260, 560, 0.35, "sawtooth", 0.09, 0);
        this.playTone(560, 320, 0.45, "sine", 0.11, 0.32);
        break;
      case "huff":
        this.playNoise(0.55, 620, 0.2);
        this.playTone(180, 90, 0.45, "sawtooth", 0.09);
        break;
      case "sneeze":
        this.playTone(620, 980, 0.09, "sawtooth", 0.09, 0);
        this.playNoise(0.28, 1900, 0.22, 0.09);
        this.playTone(480, 140, 0.22, "triangle", 0.1, 0.09);
        break;
      case "turret":
        this.playTone(520, 220, 0.09, "square", 0.06);
        break;
      case "pickup":
        this.playTone(523, 659, 0.09, "sine", 0.12, 0);
        this.playTone(659, 784, 0.14, "sine", 0.12, 0.08);
        break;
      case "tech":
        this.playTone(440, 554, 0.1, "triangle", 0.12, 0);
        this.playTone(554, 659, 0.1, "triangle", 0.12, 0.09);
        this.playTone(659, 880, 0.24, "triangle", 0.14, 0.18);
        break;
      case "fart":
        this.playTone(155, 68, 0.32, "sawtooth", 0.16, 0);
        this.playNoise(0.25, 280, 0.14, 0.04);
        break;
      case "victory":
        [523, 659, 784, 1046].forEach((f, idx) =>
          this.playTone(f, f * 1.02, 0.22, "triangle", 0.14, idx * 0.12),
        );
        break;
      case "defeat":
        [340, 290, 240, 180].forEach((f, idx) =>
          this.playTone(f, f * 0.92, 0.24, "sawtooth", 0.1, idx * 0.15),
        );
        break;
      default: {
        const _exhaustive: never = ev;
        return _exhaustive;
      }
    }
  }
}

export const soundEngine = new SoundEngine();
