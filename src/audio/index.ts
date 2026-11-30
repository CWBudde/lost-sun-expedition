import type { PhysEvent } from '../core/events';
import type { BallId, CueId, MusicTrack } from '../core/ids';
import type { AudioEngine, PlayOptions } from '../core/types';
import { soundForPhys } from './collisions';
import { type CueSource, defaultFetch, Engine, type VolumeBus } from './engine';
import { arrangement } from './musicData';
import { RollVoices } from './roll';
import { Sequencer } from './sequencer';
import { createEcho, type Echo, playNote } from './synth';

export { ALL_CUES } from './cues';
export type { CueSource } from './engine';

export interface AudioOptions {
  assetBase?: string; // default 'assets/'
  /** Injected for tests; default () => new AudioContext({ latencyHint: 'interactive' }). */
  createContext?: () => AudioContext;
  fetchArrayBuffer?: (url: string) => Promise<ArrayBuffer>;
}

export interface GameAudio extends AudioEngine {
  /** Start loading all cue files (does not need a user gesture; decoding waits for unlock()). */
  preload(): Promise<void>;
  /** Derive collision sounds from physics events (hits on walls, rubbers, metal, flippers, ball-ball; flipperMoved). */
  handlePhys(e: PhysEvent): void;
  /** Call once per rendered frame with the current time in ms; advances the music scheduler. */
  update(nowMs: number): void;
  dispose(): void;
}

/** The implementation behind createAudio, with a few extra hooks for tests and the dev page. */
export class WebGameAudio implements GameAudio {
  readonly engine: Engine;
  roll: RollVoices | null = null;
  sequencer: Sequencer | null = null;
  private echo: Echo | null = null;
  private track: MusicTrack = 'none';
  private fadeMs = 400;

  constructor(opts: AudioOptions = {}) {
    this.engine = new Engine({
      assetBase: opts.assetBase ?? 'assets/',
      createContext: opts.createContext ?? (() => new AudioContext({ latencyHint: 'interactive' })),
      fetchArrayBuffer: opts.fetchArrayBuffer ?? defaultFetch,
    });
  }

  preload(): Promise<void> {
    return this.engine.preload();
  }

  async unlock(): Promise<void> {
    await this.engine.unlock();
    const g = this.engine.graph;
    if (!g || this.sequencer) return;
    this.roll = new RollVoices(g.ctx, g.mech);
    const echo = createEcho(g.ctx, g.musicIn);
    this.echo = echo;
    this.sequencer = new Sequencer(g.ctx, g.musicIn, (track, note, t, len, vel) => {
      playNote(g.ctx, g.musicIn, track, note, t, len, vel, echo.input);
    });
    // A track requested before the gesture starts now.
    if (this.track !== 'none') this.music(this.track, this.fadeMs);
  }

  play(cue: CueId, opts?: PlayOptions): void {
    this.engine.playCue(cue, opts);
  }

  setRoll(ball: BallId, speed: number, x: number): void {
    this.roll?.setRoll(ball, speed, x);
  }

  music(track: MusicTrack, fadeMs = 400): void {
    this.track = track;
    this.fadeMs = fadeMs;
    if (track !== 'none') this.echo?.setStep(60 / arrangement(track).bpm / 4);
    this.sequencer?.music(track, fadeMs);
  }

  setVolume(bus: VolumeBus, value: number): void {
    this.engine.setVolume(bus, value);
  }

  handlePhys(e: PhysEvent): void {
    const req = soundForPhys(e);
    if (req) this.engine.playCue(req.cue, req);
  }

  update(_nowMs: number): void {
    // Timing comes from the audio clock; the frame time only paces the calls.
    this.sequencer?.update();
    this.roll?.tick();
  }

  cueSource(cue: CueId): CueSource {
    return this.engine.cueSource(cue);
  }

  dispose(): void {
    this.roll?.dispose();
    this.roll = null;
    this.sequencer = null;
    this.echo = null;
    this.engine.dispose();
  }
}

export function createAudio(opts?: AudioOptions): GameAudio {
  return new WebGameAudio(opts);
}
