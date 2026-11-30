import type { CueId } from '../core/ids';
import { ALL_CUES, isMechCue, isSting } from './cues';
import { synthCue } from './fallback';
import { clamp, type VoiceOptions, VoicePool } from './voices';

export type VolumeBus = 'master' | 'sfx' | 'music';
/** Where a cue's sound currently comes from: a decoded file, the synthesised fallback, or not known yet. */
export type CueSource = 'file' | 'fallback' | 'pending';

export const DUCK_GAIN = 10 ** (-8 / 20);
const DUCK_DOWN_S = 0.05;
const DUCK_UP_S = 0.3;

export interface EngineOptions {
  assetBase: string;
  createContext: () => AudioContext;
  fetchArrayBuffer: (url: string) => Promise<ArrayBuffer>;
}

export interface AudioGraph {
  ctx: AudioContext;
  compressor: DynamicsCompressorNode;
  master: GainNode;
  mech: GainNode;
  sfx: GainNode;
  music: GainNode;
  /** Stinger ducking, between the music input and the music bus so it never fights the volume. */
  duck: GainNode;
  /** Cross-fade gain the sequencer owns; synth notes connect here. */
  musicIn: GainNode;
}

export async function defaultFetch(url: string): Promise<ArrayBuffer> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res.arrayBuffer();
}

/** Context lifecycle, bus graph and cue playback. */
export class Engine {
  graph: AudioGraph | null = null;
  voices: VoicePool | null = null;
  private unlocking: Promise<void> | null = null;
  private fetched = new Map<CueId, ArrayBuffer>();
  private decoded = new Map<CueId, AudioBuffer>();
  private failed = new Set<CueId>();
  private fallbacks = new Map<CueId, AudioBuffer>();
  private volumes: Record<VolumeBus, number> = { master: 1, sfx: 1, music: 1 };
  private duckUntil = 0;

  constructor(private readonly opts: EngineOptions) {}

  preload(): Promise<void> {
    return Promise.all(ALL_CUES.map((cue) => this.load(cue))).then(() => undefined);
  }

  unlock(): Promise<void> {
    this.unlocking ??= this.doUnlock();
    // A later call (e.g. a second gesture after the browser suspended the context) resumes again.
    return this.unlocking.then(() => this.graph?.ctx.resume().catch(() => undefined));
  }

  cueSource(cue: CueId): CueSource {
    if (this.decoded.has(cue)) return 'file';
    if (this.failed.has(cue)) return 'fallback';
    return 'pending';
  }

  /** Play a cue; dropped silently before unlock(). */
  playCue(cue: CueId, opts: VoiceOptions = {}): void {
    const g = this.graph;
    if (!g || !this.voices) return;
    const bus = isSting(cue) ? g.sfx : isMechCue(cue) ? g.mech : g.sfx;
    const dur = this.voices.play(cue, this.bufferFor(g.ctx, cue), bus, opts);
    if (dur !== null && isSting(cue)) this.duck(g, dur);
  }

  setVolume(bus: VolumeBus, value: number): void {
    this.volumes[bus] = clamp(value, 0, 1);
    if (this.graph) this.applyVolumes(this.graph);
  }

  dispose(): void {
    this.voices?.stopAll();
    const ctx = this.graph?.ctx;
    this.graph = null;
    this.voices = null;
    void ctx?.close().catch(() => undefined);
  }

  private async doUnlock(): Promise<void> {
    const ctx = this.opts.createContext();
    const graph = this.buildGraph(ctx);
    this.graph = graph;
    this.voices = new VoicePool(ctx);
    await ctx.resume().catch(() => undefined);
    // iOS only unmutes Web Audio after a buffer has been started inside the gesture.
    const silent = ctx.createBufferSource();
    silent.buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
    silent.connect(ctx.destination);
    silent.start(0);
    const pending = [...this.fetched];
    this.fetched.clear();
    await Promise.all(pending.map(([cue, data]) => this.decode(ctx, cue, data)));
  }

  private buildGraph(ctx: AudioContext): AudioGraph {
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -10;
    compressor.ratio.value = 4;
    compressor.connect(ctx.destination);
    const master = ctx.createGain();
    master.connect(compressor);
    const bus = (): GainNode => {
      const g = ctx.createGain();
      g.connect(master);
      return g;
    };
    const mech = bus();
    const sfx = bus();
    const music = bus();
    const duck = ctx.createGain();
    duck.connect(music);
    const musicIn = ctx.createGain();
    musicIn.connect(duck);
    const graph = { ctx, compressor, master, mech, sfx, music, duck, musicIn };
    this.applyVolumes(graph);
    return graph;
  }

  private applyVolumes(g: AudioGraph): void {
    g.master.gain.value = this.volumes.master;
    g.mech.gain.value = this.volumes.sfx;
    g.sfx.gain.value = this.volumes.sfx;
    g.music.gain.value = this.volumes.music;
  }

  private async load(cue: CueId): Promise<void> {
    let data: ArrayBuffer;
    try {
      data = await this.opts.fetchArrayBuffer(`${this.opts.assetBase}audio/${cue}.wav`);
    } catch {
      this.failed.add(cue);
      return;
    }
    const ctx = this.graph?.ctx;
    if (ctx) await this.decode(ctx, cue, data);
    else this.fetched.set(cue, data);
  }

  private async decode(ctx: BaseAudioContext, cue: CueId, data: ArrayBuffer): Promise<void> {
    try {
      this.decoded.set(cue, await ctx.decodeAudioData(data));
    } catch {
      this.failed.add(cue);
    }
  }

  private bufferFor(ctx: BaseAudioContext, cue: CueId): AudioBuffer {
    const file = this.decoded.get(cue);
    if (file) return file;
    let fb = this.fallbacks.get(cue);
    if (!fb) {
      fb = synthCue(ctx, cue);
      this.fallbacks.set(cue, fb);
    }
    return fb;
  }

  private duck(g: AudioGraph, dur: number): void {
    const now = g.ctx.currentTime;
    const end = Math.max(this.duckUntil, now + dur, now + DUCK_DOWN_S);
    this.duckUntil = end;
    const p = g.duck.gain;
    p.cancelScheduledValues(now);
    p.setValueAtTime(p.value, now);
    p.linearRampToValueAtTime(DUCK_GAIN, now + DUCK_DOWN_S);
    p.setValueAtTime(DUCK_GAIN, end);
    p.linearRampToValueAtTime(1, end + DUCK_UP_S);
  }
}
