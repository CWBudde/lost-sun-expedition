import type { CueId } from '../core/ids';
import { createRng, type Rng } from '../core/rng';
import type { PlayOptions } from '../core/types';

export const MAX_VOICES = 24;
export const MAX_PER_CUE = 3;
export const RETRIGGER_S = 0.03;
const STEAL_FADE_S = 0.01;
const RATE_JITTER = 0.04;
const GAIN_JITTER_DB = 1.5;
/** Playfield width in mm used for the pan mapping. */
const TABLE_W = 514;

export interface VoiceOptions extends PlayOptions {
  /** Explicit pan -1..1; wins over `x`. */
  pan?: number;
}

interface Voice {
  cue: CueId;
  src: AudioBufferSourceNode;
  gain: GainNode;
  start: number;
  end: number;
}

export const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

export function panFromX(x: number): number {
  return clamp((x / TABLE_W) * 2 - 1, -1, 1) * 0.7;
}

/** Buffer playback with per-cue and global voice limits. */
export class VoicePool {
  private active: Voice[] = [];
  private lastTrigger = new Map<CueId, number>();
  private readonly rng: Rng;

  constructor(
    private readonly ctx: BaseAudioContext,
    seed = 0x5eed,
  ) {
    this.rng = createRng(seed);
  }

  /** Returns the voice's duration in seconds, or null when the request was dropped. */
  play(cue: CueId, buffer: AudioBuffer, dest: AudioNode, opts: VoiceOptions = {}): number | null {
    const now = this.ctx.currentTime;
    const last = this.lastTrigger.get(cue);
    if (last !== undefined && now - last < RETRIGGER_S) return null;
    this.lastTrigger.set(cue, now);
    this.prune(now);

    const sameCue = this.active.filter((v) => v.cue === cue);
    const oldestSame = sameCue[0];
    if (sameCue.length >= MAX_PER_CUE && oldestSame) this.steal(oldestSame, now);
    const oldest = this.active[0];
    if (this.active.length >= MAX_VOICES && oldest) this.steal(oldest, now);

    const rate = (opts.rate ?? 1) * (1 + this.rng.range(-RATE_JITTER, RATE_JITTER));
    const gainDb = this.rng.range(-GAIN_JITTER_DB, GAIN_JITTER_DB);
    const level = (opts.gain ?? 1) * 10 ** (gainDb / 20);
    const pan = opts.pan ?? (opts.x === undefined ? 0 : panFromX(opts.x));

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = rate;
    const gain = this.ctx.createGain();
    gain.gain.value = level;
    const panner = this.ctx.createStereoPanner();
    panner.pan.value = pan;
    src.connect(gain);
    gain.connect(panner);
    panner.connect(dest);
    src.onended = () => {
      src.disconnect();
      gain.disconnect();
      panner.disconnect();
    };
    src.start(now);
    const dur = buffer.duration / rate;
    this.active.push({ cue, src, gain, start: now, end: now + dur });
    return dur;
  }

  activeCount(cue?: CueId): number {
    this.prune(this.ctx.currentTime);
    return cue === undefined ? this.active.length : this.active.filter((v) => v.cue === cue).length;
  }

  stopAll(): void {
    const now = this.ctx.currentTime;
    for (const v of [...this.active]) this.steal(v, now);
  }

  private prune(now: number): void {
    // Time-based so the bookkeeping does not depend on `onended` arriving promptly.
    this.active = this.active.filter((v) => v.end > now);
  }

  private steal(v: Voice, now: number): void {
    const g = v.gain.gain;
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    g.linearRampToValueAtTime(0, now + STEAL_FADE_S);
    v.src.stop(now + STEAL_FADE_S);
    this.active = this.active.filter((a) => a !== v);
  }
}
