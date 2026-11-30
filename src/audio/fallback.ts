import type { CueId } from '../core/ids';
import { createRng } from '../core/rng';
import { isSting, type SfxCue, type StingCue } from './cues';

/** A damped sine; `glide` is the frequency ratio reached at the end of the buffer. */
interface Tone {
  f: number;
  amp: number;
  decay: number;
  glide?: number;
}

interface SfxSpec {
  dur: number;
  noise: number;
  noiseDecay: number;
  /** One-pole low-pass coefficient for the noise: 1 = white, small = dull thud. */
  noiseTone: number;
  tones: Tone[];
}

const t = (f: number, amp: number, decay: number, glide?: number): Tone =>
  glide === undefined ? { f, amp, decay } : { f, amp, decay, glide };

const s = (dur: number, noise: number, noiseDecay: number, noiseTone: number, ...tones: Tone[]): SfxSpec => ({
  dur,
  noise,
  noiseDecay,
  noiseTone,
  tones,
});

// Low thumps for coils, bright clicks for switches, inharmonic partials for metal.
const SFX: Record<SfxCue, SfxSpec> = {
  'sfx.flipper.up': s(0.09, 0.6, 0.015, 0.3, t(90, 1, 0.04), t(180, 0.4, 0.02)),
  'sfx.flipper.down': s(0.07, 0.4, 0.01, 0.3, t(70, 0.7, 0.03)),
  'sfx.plunger.pull': s(0.15, 0.5, 0.1, 0.15, t(220, 0.2, 0.08, 1.3)),
  'sfx.plunger.release': s(0.12, 0.7, 0.03, 0.4, t(110, 0.8, 0.05), t(330, 0.2, 0.02)),
  'sfx.sling': s(0.1, 0.7, 0.02, 0.35, t(85, 1, 0.045), t(140, 0.4, 0.03)),
  'sfx.bumper': s(0.16, 0.8, 0.025, 0.35, t(65, 1, 0.07), t(130, 0.5, 0.04)),
  'sfx.drop.down': s(0.08, 0.5, 0.015, 0.4, t(160, 0.6, 0.03)),
  'sfx.drop.reset': s(0.15, 0.6, 0.04, 0.3, t(120, 0.6, 0.06), t(240, 0.3, 0.04)),
  'sfx.standup': s(0.06, 0.4, 0.008, 0.8, t(1800, 0.5, 0.012)),
  'sfx.rollover': s(0.06, 0.3, 0.006, 0.9, t(2400, 0.5, 0.01), t(3600, 0.2, 0.008)),
  'sfx.spinner': s(0.06, 0.2, 0.005, 0.8, t(1500, 0.4, 0.012)),
  'sfx.saucer.in': s(0.14, 0.5, 0.03, 0.3, t(140, 0.7, 0.06), t(420, 0.2, 0.04)),
  'sfx.saucer.kick': s(0.12, 0.7, 0.02, 0.35, t(75, 1, 0.05)),
  'sfx.ramp.enter': s(0.12, 0.3, 0.04, 0.6, t(900, 0.4, 0.05, 1.4)),
  'sfx.gate': s(0.07, 0.2, 0.006, 0.8, t(1200, 0.5, 0.02), t(2600, 0.25, 0.015)),
  'sfx.ball.wall': s(0.06, 0.5, 0.008, 0.5, t(400, 0.4, 0.015)),
  'sfx.ball.rubber': s(0.08, 0.3, 0.01, 0.3, t(180, 0.6, 0.03)),
  'sfx.ball.metal': s(0.2, 0.2, 0.004, 1, t(2900, 0.6, 0.09), t(4370, 0.35, 0.06)),
  'sfx.ball.ball': s(0.06, 0.3, 0.004, 0.9, t(3200, 0.7, 0.01)),
  'sfx.kickback': s(0.14, 0.8, 0.02, 0.35, t(60, 1, 0.06), t(120, 0.4, 0.04)),
  'sfx.drain': s(0.2, 0.2, 0.05, 0.3, t(600, 0.8, 0.15, 0.35)),
  'sfx.trough': s(0.12, 0.5, 0.03, 0.4, t(250, 0.5, 0.05), t(520, 0.3, 0.04)),
  'sfx.knocker': s(0.15, 0.9, 0.015, 0.4, t(110, 0.9, 0.06), t(230, 0.6, 0.05)),
  'sfx.tilt.warn': s(0.2, 0.1, 0.02, 0.5, t(220, 0.7, 0.18), t(233, 0.5, 0.18)),
  'sfx.tilt': s(0.2, 0.3, 0.1, 0.3, t(110, 0.8, 0.2, 0.7), t(117, 0.6, 0.2, 0.7)),
  'sfx.vault.open': s(0.2, 0.6, 0.1, 0.2, t(90, 0.6, 0.15, 1.5)),
  'sfx.bonus.tick': s(0.06, 0.1, 0.005, 0.8, t(1760, 0.6, 0.03)),
};

interface StingSpec {
  /** MIDI notes, all from D Phrygian dominant (D Eb F# G A Bb C). */
  notes: number[];
  /** Seconds between note onsets. */
  gap: number;
  dur: number;
}

const STINGS: Record<StingCue, StingSpec> = {
  'sting.skill': { notes: [69, 74, 78], gap: 0.1, dur: 0.6 },
  'sting.mission.start': { notes: [62, 66, 69, 74, 75], gap: 0.12, dur: 1.2 },
  'sting.mission.done': { notes: [66, 69, 74, 78], gap: 0.12, dur: 1.0 },
  'sting.mission.fail': { notes: [74, 72, 70, 69, 63], gap: 0.15, dur: 1.2 },
  'sting.lock': { notes: [62, 69, 75], gap: 0.14, dur: 0.8 },
  'sting.multiball': { notes: [62, 63, 66, 67, 69], gap: 0.08, dur: 1.0 },
  'sting.jackpot': { notes: [69, 74, 78, 81], gap: 0.09, dur: 1.1 },
  'sting.super': { notes: [74, 78, 81, 86, 90], gap: 0.07, dur: 1.4 },
  'sting.extraball': { notes: [67, 70, 74, 79], gap: 0.1, dur: 1.0 },
  'sting.gameover': { notes: [69, 67, 66, 63, 62], gap: 0.2, dur: 1.5 },
  'sting.hiscore': { notes: [62, 69, 74, 78, 81], gap: 0.12, dur: 1.5 },
};

const PEAK = 0.8;

function hashCue(cue: string): number {
  let h = 2166136261;
  for (let i = 0; i < cue.length; i++) h = Math.imul(h ^ cue.charCodeAt(i), 16777619);
  return h >>> 0;
}

function renderSfx(spec: SfxSpec, sr: number, seed: number): Float32Array {
  const n = Math.round(spec.dur * sr);
  const out = new Float32Array(n);
  const rng = createRng(seed);
  const phases = spec.tones.map(() => 0);
  let lp = 0;
  for (let i = 0; i < n; i++) {
    const time = i / sr;
    lp += spec.noiseTone * (rng.range(-1, 1) - lp);
    let v = spec.noise * lp * Math.exp(-time / spec.noiseDecay);
    spec.tones.forEach((tone, k) => {
      const f = tone.f * (tone.glide ?? 1) ** (time / spec.dur);
      const ph = (phases[k] ?? 0) + (2 * Math.PI * f) / sr;
      phases[k] = ph;
      v += tone.amp * Math.sin(ph) * Math.exp(-time / tone.decay);
    });
    out[i] = v;
  }
  return out;
}

function renderSting(spec: StingSpec, sr: number): Float32Array {
  const n = Math.round(spec.dur * sr);
  const out = new Float32Array(n);
  spec.notes.forEach((note, k) => {
    const f = 440 * 2 ** ((note - 69) / 12);
    const start = Math.round(k * spec.gap * sr);
    // The last note rings longest so the arpeggio resolves rather than stops.
    const decay = k === spec.notes.length - 1 ? spec.dur * 0.3 : 0.18;
    for (let i = start; i < n; i++) {
      const time = (i - start) / sr;
      const w = 2 * Math.PI * f * time;
      const env = Math.min(1, time / 0.004) * Math.exp(-time / decay);
      out[i] = (out[i] ?? 0) + env * (Math.sin(w) + 0.3 * Math.sin(2 * w) + 0.1 * Math.sin(3 * w));
    }
  });
  return out;
}

/** Fade ends to avoid clicks, then normalise so every placeholder has the same peak. */
function finish(data: Float32Array, sr: number): void {
  const edge = Math.min(Math.round(0.004 * sr), data.length >> 2);
  for (let i = 0; i < edge; i++) {
    const w = i / edge;
    data[i] = (data[i] ?? 0) * w;
    const j = data.length - 1 - i;
    data[j] = (data[j] ?? 0) * w;
  }
  let peak = 0;
  for (const v of data) peak = Math.max(peak, Math.abs(v));
  if (peak > 0) {
    const k = PEAK / peak;
    for (let i = 0; i < data.length; i++) data[i] = (data[i] ?? 0) * k;
  }
}

/** Deterministic placeholder for a cue whose file is missing or undecodable. */
export function synthCue(ctx: BaseAudioContext, cue: CueId): AudioBuffer {
  const sr = ctx.sampleRate;
  const data = isSting(cue) ? renderSting(STINGS[cue], sr) : renderSfx(SFX[cue], sr, hashCue(cue));
  finish(data, sr);
  const buf = ctx.createBuffer(1, data.length, sr);
  buf.getChannelData(0).set(data);
  return buf;
}
