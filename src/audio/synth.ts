import { createRng } from '../core/rng';
import type { DrumName, TrackName } from './musicData';

const mtof = (m: number): number => 440 * 2 ** ((m - 69) / 12);

const noiseCache = new WeakMap<BaseAudioContext, AudioBuffer>();

function noiseBuffer(ctx: BaseAudioContext): AudioBuffer {
  let buf = noiseCache.get(ctx);
  if (!buf) {
    const len = Math.round(ctx.sampleRate);
    buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    const rng = createRng(0xd2a1);
    for (let i = 0; i < len; i++) data[i] = rng.range(-1, 1);
    noiseCache.set(ctx, buf);
  }
  return buf;
}

/**
 * Attack to `peak`, decay toward `peak * sustain`, release from `off`.
 * Returns the time by which the envelope is inaudible.
 */
function adsr(
  g: AudioParam,
  t: number,
  peak: number,
  attack: number,
  decay: number,
  sustain: number,
  off: number,
  release: number,
): number {
  const offAt = Math.max(off, t + attack);
  g.setValueAtTime(0, t);
  g.linearRampToValueAtTime(peak, t + attack);
  g.setTargetAtTime(peak * sustain, t + attack, decay);
  g.setTargetAtTime(0, offAt, release);
  return offAt + release * 5;
}

/** A percussive hit: instant attack, exponential-ish decay. */
function hit(g: AudioParam, t: number, peak: number, decay: number): number {
  g.setValueAtTime(peak, t);
  g.setTargetAtTime(0, t + 0.002, decay);
  return t + decay * 6;
}

/** Stop all sources at `end` and disconnect every node of the note once they have ended. */
function finish(sources: AudioScheduledSourceNode[], nodes: AudioNode[], t: number, end: number): void {
  for (const s of sources) {
    s.start(t);
    s.stop(end);
  }
  const first = sources[0];
  if (first)
    first.onended = () => {
      for (const n of nodes) n.disconnect();
    };
}

function osc(ctx: BaseAudioContext, type: OscillatorType, freq: number): OscillatorNode {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.value = freq;
  return o;
}

function filter(ctx: BaseAudioContext, type: BiquadFilterType, freq: number, q: number): BiquadFilterNode {
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  return f;
}

function chain(...nodes: AudioNode[]): void {
  for (let i = 0; i + 1 < nodes.length; i++) nodes[i]?.connect(nodes[i + 1] as AudioNode);
}

function playDrum(ctx: BaseAudioContext, dest: AudioNode, drum: DrumName, t: number, vel: number): number {
  const gain = ctx.createGain();
  if (drum === 'kick' || drum === 'tom') {
    const [f0, f1, sweep, peak, decay] =
      drum === 'kick' ? [130, 42, 0.11, 0.7, 0.07] : [170 + vel * 30, 95, 0.22, 0.42, 0.09];
    const o = osc(ctx, 'sine', f0);
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + sweep);
    chain(o, gain, dest);
    finish([o], [o, gain], t, hit(gain.gain, t, peak * vel, decay));
    return 2;
  }
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(ctx);
  const [type, freq, peak, decay, q]: [BiquadFilterType, number, number, number, number] =
    drum === 'snare'
      ? ['bandpass', 1800, 0.42, 0.045, 0.7]
      : drum === 'crash'
        ? ['highpass', 4500, 0.16, 0.28, 0.5]
        : ['highpass', 7000, 0.2, 0.014, 0.5];
  const f = filter(ctx, type, freq, q);
  chain(src, f, gain, dest);
  const end = hit(gain.gain, t, peak * vel, decay);
  // Vary the read offset so consecutive hits do not share an identical noise waveform.
  src.start(t, (t * 7.31) % 0.8);
  src.stop(end);
  src.onended = () => {
    src.disconnect();
    f.disconnect();
    gain.disconnect();
  };
  return 3;
}

export interface Echo {
  /** Voices that should echo connect here as well as to the dry bus. */
  readonly input: AudioNode;
  /** Tune the repeats to the tempo: one echo every three sequencer steps. */
  setStep(stepSec: number): void;
}

/** A dark feedback delay into `dest`; it gives the melody and the plucks some room. */
export function createEcho(ctx: BaseAudioContext, dest: AudioNode): Echo {
  const input = ctx.createGain();
  input.gain.value = 0.28;
  const delay = ctx.createDelay(1);
  const tone = filter(ctx, 'lowpass', 2200, 0.5);
  const feedback = ctx.createGain();
  feedback.gain.value = 0.32;
  chain(input, delay, tone, dest);
  chain(tone, feedback, delay);
  return {
    input,
    setStep: (stepSec) => delay.delayTime.setTargetAtTime(Math.min(1, stepSec * 3), ctx.currentTime, 0.05),
  };
}

/** Lead and second voice: two detuned saws with a brassy filter attack and a delayed vibrato. */
function playBrass(
  ctx: BaseAudioContext,
  dest: AudioNode,
  send: AudioNode | undefined,
  freq: number,
  t: number,
  len: number,
  peak: number,
  bright: number,
): number {
  const gain = ctx.createGain();
  const a = osc(ctx, 'sawtooth', freq);
  const b = osc(ctx, 'sawtooth', freq);
  a.detune.value = -7;
  b.detune.value = 7;
  const f = filter(ctx, 'lowpass', 700, 2);
  f.frequency.setValueAtTime(700, t);
  f.frequency.linearRampToValueAtTime(1600 + 1600 * bright, t + 0.05);
  f.frequency.setTargetAtTime(1200 + 300 * bright, t + 0.05, 0.2);
  a.connect(f);
  chain(b, f, gain, dest);
  if (send) gain.connect(send);
  const sources: AudioScheduledSourceNode[] = [a, b];
  const nodes: AudioNode[] = [a, b, f, gain];
  // Only held notes get vibrato, and only after they have settled, as a player would.
  if (len > 0.3) {
    const lfo = osc(ctx, 'sine', 5.6);
    const depth = ctx.createGain();
    depth.gain.setValueAtTime(0, t);
    depth.gain.setValueAtTime(0, t + 0.18);
    depth.gain.linearRampToValueAtTime(11, t + 0.45);
    chain(lfo, depth);
    depth.connect(a.detune);
    depth.connect(b.detune);
    sources.push(lfo);
    nodes.push(lfo, depth);
  }
  finish(sources, nodes, t, adsr(gain.gain, t, peak, 0.02, 0.2, 0.7, t + len * 0.92, 0.06));
  return nodes.length;
}

/**
 * Schedule one note of a track. `note` is a MIDI number, or a drum name for the drum track.
 * `send` is the echo input for the voices that use it.
 * Returns the number of nodes created (for budget checks).
 */
export function playNote(
  ctx: BaseAudioContext,
  dest: AudioNode,
  track: TrackName,
  note: number | DrumName,
  t: number,
  len: number,
  vel: number,
  send?: AudioNode,
): number {
  if (typeof note !== 'number') return playDrum(ctx, dest, note, t, vel);
  // Pitched notes on the drum track are not used by the arrangement; play them as a tom.
  if (track === 'drums') return playDrum(ctx, dest, 'tom', t, vel);
  const freq = mtof(note);
  if (track === 'lead') return playBrass(ctx, dest, send, freq, t, len, 0.15 * vel, vel);
  if (track === 'harmony') return playBrass(ctx, dest, send, freq, t, len, 0.08 * vel, vel * 0.5);
  const gain = ctx.createGain();
  switch (track) {
    case 'bass': {
      // The filter snaps shut after the attack so the gallop stays articulate.
      const o = osc(ctx, 'sawtooth', freq);
      const f = filter(ctx, 'lowpass', 300, 3);
      f.frequency.setValueAtTime(500 + 1100 * vel, t);
      f.frequency.setTargetAtTime(300 + 250 * vel, t + 0.01, 0.07);
      chain(o, f, gain, dest);
      finish([o], [o, f, gain], t, adsr(gain.gain, t, 0.27 * vel, 0.006, 0.12, 0.55, t + len * 0.85, 0.03));
      return 3;
    }
    case 'ostinato': {
      const o = osc(ctx, 'square', freq);
      const f = filter(ctx, 'bandpass', freq * 2, 1.5);
      chain(o, f, gain, dest);
      if (send) gain.connect(send);
      finish([o], [o, f, gain], t, adsr(gain.gain, t, 0.28 * vel, 0.003, 0.06, 0, t + len, 0.04));
      return 3;
    }
    case 'stab': {
      const o = osc(ctx, 'sawtooth', freq);
      const f = filter(ctx, 'lowpass', 900, 1.5);
      f.frequency.setValueAtTime(900, t);
      f.frequency.linearRampToValueAtTime(2600, t + 0.02);
      f.frequency.setTargetAtTime(1100, t + 0.02, 0.08);
      chain(o, f, gain, dest);
      finish([o], [o, f, gain], t, adsr(gain.gain, t, 0.1 * vel, 0.01, 0.1, 0.5, t + len * 0.8, 0.04));
      return 3;
    }
    case 'pad': {
      const a = osc(ctx, 'sawtooth', freq);
      const b = osc(ctx, 'sawtooth', freq);
      a.detune.value = -9;
      b.detune.value = 9;
      const f = filter(ctx, 'lowpass', 900, 0.7);
      a.connect(f);
      chain(b, f, gain, dest);
      finish([a, b], [a, b, f, gain], t, adsr(gain.gain, t, 0.028 * vel, 0.35, 1, 1, t + len, 0.3));
      return 4;
    }
  }
}
