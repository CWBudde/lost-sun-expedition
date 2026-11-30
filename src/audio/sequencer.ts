import type { MusicTrack } from '../core/ids';
import {
  type Arrangement,
  arrangement,
  type DrumName,
  LOOP_STEPS,
  type NoteEvent,
  TRACK_NAMES,
  type TrackName,
} from './musicData';

export const LOOKAHEAD_S = 0.12;
/** Behind by more than this (background tab), the scheduler realigns instead of catching up. */
export const MAX_LAG_S = 0.5;
const START_DELAY_S = 0.05;

export type NotePlayer = (
  track: TrackName,
  note: number | DrumName,
  timeSec: number,
  lenSec: number,
  vel: number,
) => void;

interface StepNote {
  track: TrackName;
  ev: NoteEvent;
}

interface PendingSwitch {
  track: MusicTrack;
  at: number;
  restart: boolean;
}

function indexBySteps(a: Arrangement): StepNote[][] {
  const steps: StepNote[][] = Array.from({ length: LOOP_STEPS }, () => []);
  for (const track of TRACK_NAMES) {
    for (const ev of a.tracks[track]) steps[ev.step]?.push({ track, ev });
  }
  return steps;
}

const stepDuration = (bpm: number): number => 60 / bpm / 4;

/** Look-ahead step sequencer driving `player` from `ctx.currentTime`. */
export class Sequencer {
  private track: MusicTrack = 'none';
  private steps: StepNote[][] = indexBySteps(arrangement('none'));
  private stepDur = stepDuration(arrangement('none').bpm);
  private step = 0;
  private stepTime = 0;
  private pending: PendingSwitch | null = null;

  constructor(
    private readonly ctx: BaseAudioContext,
    /** Gain used for the cross-fade; the player is expected to feed into it. */
    private readonly fade: GainNode,
    private readonly player: NotePlayer,
  ) {}

  /** The track that is playing or about to play after a pending switch. */
  current(): MusicTrack {
    return this.pending ? this.pending.track : this.track;
  }

  /** Step index (0..LOOP_STEPS-1) and start time of the next step to schedule. */
  position(): { track: MusicTrack; step: number; time: number } {
    return { track: this.track, step: this.step, time: this.stepTime };
  }

  music(track: MusicTrack, fadeMs = 400): void {
    const from = this.current();
    if (track === from) return;
    const now = this.ctx.currentTime;
    const fadeS = Math.max(0, fadeMs) / 1000;
    const g = this.fade.gain;
    g.cancelScheduledValues(now);

    if (this.track === 'none') {
      // Nothing is sounding: start at once from bar 1 and fade in.
      this.pending = null;
      this.apply(track);
      this.step = 0;
      this.stepTime = now + START_DELAY_S;
      g.setValueAtTime(0, now);
      g.linearRampToValueAtTime(1, now + Math.max(fadeS, 0.01));
      return;
    }

    const half = track === 'none' ? fadeS : fadeS / 2;
    const at = now + half;
    const restart = from === 'none' || from === 'attract' || track === 'attract';
    this.pending = { track, at, restart };
    g.setValueAtTime(g.value, now);
    g.linearRampToValueAtTime(0, at);
    if (track !== 'none') g.linearRampToValueAtTime(1, at + half);
  }

  update(): void {
    const now = this.ctx.currentTime;
    const horizon = now + LOOKAHEAD_S;
    for (;;) {
      if (this.pending && (this.stepTime >= this.pending.at || this.track === 'none')) {
        const p = this.pending;
        this.pending = null;
        this.apply(p.track);
        if (p.restart) this.step = 0;
        if (p.track === 'none') return;
      }
      if (this.track === 'none') return;
      if (this.stepTime < now) {
        // Steps whose time has passed are dropped, never played late; after a long stall this
        // jumps straight to the grid position that is due next instead of looping step by step.
        const lag = now - this.stepTime;
        const skip = lag > MAX_LAG_S ? Math.ceil(lag / this.stepDur) : 1;
        this.step = (this.step + skip) % LOOP_STEPS;
        this.stepTime += skip * this.stepDur;
        continue;
      }
      if (this.stepTime >= horizon) return;
      for (const { track, ev } of this.steps[this.step] ?? []) {
        this.player(track, ev.note, this.stepTime, ev.len * this.stepDur, ev.vel);
      }
      this.step = (this.step + 1) % LOOP_STEPS;
      this.stepTime += this.stepDur;
    }
  }

  private apply(track: MusicTrack): void {
    this.track = track;
    const a = arrangement(track);
    this.steps = indexBySteps(a);
    this.stepDur = stepDuration(a.bpm);
  }
}
