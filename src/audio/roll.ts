import type { BallId } from '../core/ids';
import { createRng } from '../core/rng';
import { clamp, panFromX } from './voices';

export const MAX_ROLL_VOICES = 4;
const NOISE_S = 2;
const TIME_CONSTANT = 0.04;
const RELEASE_AFTER_S = 1;

export function rollCutoff(speed: number): number {
  return 300 + 2200 * clamp(speed / 4000, 0, 1);
}

export function rollGain(speed: number): number {
  return 0.25 * clamp(speed / 3000, 0, 1) ** 2;
}

interface RollVoice {
  src: AudioBufferSourceNode;
  filter: BiquadFilterNode;
  gain: GainNode;
  panner: StereoPannerNode;
  /** Context time at which the ball went quiet, or null while rolling. */
  silentSince: number | null;
}

/** Live rolling-ball noise, one looped voice per ball. */
export class RollVoices {
  private voices = new Map<BallId, RollVoice>();

  constructor(
    private readonly ctx: BaseAudioContext,
    private readonly dest: AudioNode,
  ) {}

  setRoll(ball: BallId, speed: number, x: number): void {
    const now = this.ctx.currentTime;
    let v = this.voices.get(ball);
    if (speed <= 0) {
      if (v && v.silentSince === null) {
        v.gain.gain.setTargetAtTime(0, now, TIME_CONSTANT);
        v.silentSince = now;
      }
      return;
    }
    if (!v) {
      if (this.voices.size >= MAX_ROLL_VOICES && !this.evictSilent()) return;
      v = this.create(ball);
    }
    v.filter.frequency.setTargetAtTime(rollCutoff(speed), now, TIME_CONSTANT);
    v.gain.gain.setTargetAtTime(rollGain(speed), now, TIME_CONSTANT);
    v.panner.pan.setTargetAtTime(panFromX(x), now, TIME_CONSTANT);
    v.silentSince = null;
  }

  /** Release voices that have been silent for a second. */
  tick(): void {
    const now = this.ctx.currentTime;
    for (const [ball, v] of this.voices) {
      if (v.silentSince !== null && now - v.silentSince >= RELEASE_AFTER_S) this.release(ball);
    }
  }

  count(): number {
    return this.voices.size;
  }

  dispose(): void {
    for (const ball of [...this.voices.keys()]) this.release(ball);
  }

  private evictSilent(): boolean {
    let pick: BallId | null = null;
    let since = Number.POSITIVE_INFINITY;
    for (const [ball, v] of this.voices) {
      if (v.silentSince !== null && v.silentSince < since) {
        since = v.silentSince;
        pick = ball;
      }
    }
    if (pick === null) return false;
    this.release(pick);
    return true;
  }

  private create(ball: BallId): RollVoice {
    const ctx = this.ctx;
    const len = Math.round(NOISE_S * ctx.sampleRate);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    const rng = createRng(0x2011 + ball);
    for (let i = 0; i < len; i++) data[i] = rng.range(-1, 1);

    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 1.2;
    filter.frequency.value = rollCutoff(0);
    const gain = ctx.createGain();
    gain.gain.value = 0;
    const panner = ctx.createStereoPanner();
    src.connect(filter);
    filter.connect(gain);
    gain.connect(panner);
    panner.connect(this.dest);
    src.start(ctx.currentTime);
    const v: RollVoice = { src, filter, gain, panner, silentSince: null };
    this.voices.set(ball, v);
    return v;
  }

  private release(ball: BallId): void {
    const v = this.voices.get(ball);
    if (!v) return;
    v.src.stop();
    v.src.disconnect();
    v.filter.disconnect();
    v.gain.disconnect();
    v.panner.disconnect();
    this.voices.delete(ball);
  }
}
