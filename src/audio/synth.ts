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
      drum === 'kick' ? [130, 42, 0.11, 0.9, 0.07] : [170 + vel * 30, 95, 0.22, 0.5, 0.09];
    const o = osc(ctx, 'sine', f0);
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + sweep);
    chain(o, gain, dest);
    finish([o], [o, gain], t, hit(gain.gain, t, peak * vel, decay));
    return 2;
  }
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(ctx);
  const [type, freq, peak, decay]: [BiquadFilterType, number, number, number] =
    drum === 'snare' ? ['bandpass', 1800, 0.55, 0.045] : ['highpass', 7000, 0.2, 0.014];
  const f = filter(ctx, type, freq, drum === 'snare' ? 0.7 : 0.5);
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

/**
 * Schedule one note of a track. `note` is a MIDI number, or a drum name for the drum track.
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
): number {
  if (typeof note !== 'number') return playDrum(ctx, dest, note, t, vel);
  // Pitched notes on the drum track are not used by the arrangement; play them as a tom.
  if (track === 'drums') return playDrum(ctx, dest, 'tom', t, vel);
  const freq = mtof(note);
  const gain = ctx.createGain();
  switch (track) {
    case 'bass': {
      const o = osc(ctx, 'sawtooth', freq);
      const f = filter(ctx, 'lowpass', 350 + 700 * vel, 3);
      chain(o, f, gain, dest);
      finish([o], [o, f, gain], t, adsr(gain.gain, t, 0.32 * vel, 0.008, 0.12, 0.55, t + len * 0.85, 0.03));
      return 3;
    }
    case 'lead': {
      // Brassy: the filter opens on the attack and settles, like a bugle's bright onset.
      const o = osc(ctx, 'sawtooth', freq);
      const f = filter(ctx, 'lowpass', 700, 2);
      f.frequency.setValueAtTime(700, t);
      f.frequency.linearRampToValueAtTime(1800 + 1400 * vel, t + 0.05);
      f.frequency.setTargetAtTime(1300, t + 0.05, 0.2);
      chain(o, f, gain, dest);
      finish([o], [o, f, gain], t, adsr(gain.gain, t, 0.12 * vel, 0.02, 0.2, 0.7, t + len * 0.92, 0.06));
      return 3;
    }
    case 'ostinato': {
      const o = osc(ctx, 'square', freq);
      const f = filter(ctx, 'bandpass', freq * 3, 1.5);
      chain(o, f, gain, dest);
      finish([o], [o, f, gain], t, adsr(gain.gain, t, 0.22 * vel, 0.003, 0.06, 0, t + len, 0.04));
      return 3;
    }
    case 'pad': {
      const a = osc(ctx, 'sawtooth', freq);
      const b = osc(ctx, 'sawtooth', mtof(note + 7));
      b.detune.value = 6;
      const f = filter(ctx, 'lowpass', 1000, 0.7);
      a.connect(f);
      chain(b, f, gain, dest);
      finish([a, b], [a, b, f, gain], t, adsr(gain.gain, t, 0.05 * vel, 0.35, 1, 1, t + len, 0.3));
      return 4;
    }
  }
}
