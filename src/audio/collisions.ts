import type { HitKind, PhysEvent } from '../core/events';
import type { CueId } from '../core/ids';
import { clamp, type VoiceOptions } from './voices';

export interface CueRequest extends VoiceOptions {
  cue: CueId;
}

/** Impact speed (mm/s) that plays at full gain. */
const FULL_HIT_SPEED = 3000;
const FULL_LAUNCH_SPEED = 4000;
const FLIPPER_HIT_RATE = 0.8;
const FLIPPER_PAN = 0.4;

// Bumpers, slings, standups, drops and kickbacks are voiced by the rules (they know whether the
// device fired), so physics contacts with them stay silent here.
const HIT_CUES: Partial<Record<HitKind, CueId>> = {
  wall: 'sfx.ball.wall',
  rubber: 'sfx.ball.rubber',
  metal: 'sfx.ball.metal',
  ball: 'sfx.ball.ball',
  flipper: 'sfx.ball.rubber',
};

export function hitGain(speed: number): number {
  return clamp((Math.max(0, speed) / FULL_HIT_SPEED) ** 1.3, 0.05, 1);
}

function flipperPan(id: string): number {
  if (id.includes('.l')) return -FLIPPER_PAN;
  if (id.includes('.r')) return FLIPPER_PAN;
  return 0;
}

/** The sound a physics event should make, or null. */
export function soundForPhys(e: PhysEvent): CueRequest | null {
  switch (e.type) {
    case 'hit': {
      const cue = HIT_CUES[e.kind];
      if (!cue) return null;
      return { cue, gain: hitGain(e.speed), rate: e.kind === 'flipper' ? FLIPPER_HIT_RATE : 1, x: e.x };
    }
    case 'flipperMoved':
      if (e.phase === 'stop') return null;
      return {
        cue: e.phase === 'up' ? 'sfx.flipper.up' : 'sfx.flipper.down',
        gain: 1,
        rate: 1,
        pan: flipperPan(e.id),
      };
    case 'launched':
      return { cue: 'sfx.plunger.release', gain: clamp(e.speed / FULL_LAUNCH_SPEED, 0.2, 1), rate: 1 };
    default:
      return null;
  }
}
