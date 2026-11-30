import type { CueId } from '../core/ids';

export type SfxCue = Extract<CueId, `sfx.${string}`>;
export type StingCue = Extract<CueId, `sting.${string}`>;

// A Record keyed by CueId makes the compiler reject a list that misses or invents a cue.
const CUE_SET: Record<CueId, true> = {
  'sfx.flipper.up': true,
  'sfx.flipper.down': true,
  'sfx.plunger.pull': true,
  'sfx.plunger.release': true,
  'sfx.sling': true,
  'sfx.bumper': true,
  'sfx.drop.down': true,
  'sfx.drop.reset': true,
  'sfx.standup': true,
  'sfx.rollover': true,
  'sfx.spinner': true,
  'sfx.saucer.in': true,
  'sfx.saucer.kick': true,
  'sfx.ramp.enter': true,
  'sfx.gate': true,
  'sfx.ball.wall': true,
  'sfx.ball.rubber': true,
  'sfx.ball.metal': true,
  'sfx.ball.ball': true,
  'sfx.kickback': true,
  'sfx.drain': true,
  'sfx.trough': true,
  'sfx.knocker': true,
  'sfx.tilt.warn': true,
  'sfx.tilt': true,
  'sfx.vault.open': true,
  'sfx.bonus.tick': true,
  'sting.skill': true,
  'sting.mission.start': true,
  'sting.mission.done': true,
  'sting.mission.fail': true,
  'sting.lock': true,
  'sting.multiball': true,
  'sting.jackpot': true,
  'sting.super': true,
  'sting.extraball': true,
  'sting.gameover': true,
  'sting.hiscore': true,
};

export const ALL_CUES: readonly CueId[] = Object.keys(CUE_SET) as CueId[];

export function isSting(cue: CueId): cue is StingCue {
  return cue.startsWith('sting.');
}

/** Cues routed to the `mech` bus: ball contacts and flippers (the roll voice goes there too). */
export function isMechCue(cue: CueId): boolean {
  return cue.startsWith('sfx.ball.') || cue.startsWith('sfx.flipper.');
}
