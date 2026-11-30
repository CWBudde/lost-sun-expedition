import type { Action } from '../core/ids';
import { STEP_HZ } from '../core/units';
import { showPlunge, skipBonus, startGame } from './ballflow';
import type { RulesCore } from './context';
import { entryConfirm, entryLetter } from './endgame';
import { rotateTopLanes, SAUCER_KICK_MS } from './scoring';
import { NEVER } from './state';
import { EL, SW } from './tableIds';

export const NUDGE_SPEED = 150;
export const TILT_PER_NUDGE = 1.0;
export const TILT_DECAY_PER_S = 0.5;
export const TILT_WARN_LEVEL = 2.0;
export const TILT_WARNINGS = 3;

export function handleAction(core: RulesCore, action: Action, pressed: boolean): void {
  switch (action) {
    case 'start':
      if (pressed && (core.state.flow === 'attract' || core.state.flow === 'gameOver')) startGame(core);
      return;
    case 'flipL':
    case 'flipR':
      flipper(core, action === 'flipL' ? 'left' : 'right', pressed);
      return;
    case 'plunge':
      plunge(core, pressed);
      return;
    case 'nudgeL':
      nudge(core, pressed, -NUDGE_SPEED, 0);
      return;
    case 'nudgeR':
      nudge(core, pressed, NUDGE_SPEED, 0);
      return;
    case 'nudgeUp':
      nudge(core, pressed, 0, NUDGE_SPEED);
      return;
    case 'pause':
      return;
  }
}

function flipper(core: RulesCore, side: 'left' | 'right', pressed: boolean): void {
  const id = side === 'left' ? EL.flipperL : EL.flipperR;
  const s = core.state;
  if (!pressed) {
    // Always forwarded so a flipper can never stick up (tilt, ball end, phase change).
    core.effect({ type: 'phys', cmd: { type: 'flipper', id, on: false } });
    return;
  }
  if (core.inBall()) {
    if (s.tilted) return;
    core.effect({ type: 'phys', cmd: { type: 'flipper', id, on: true } });
    s.topLit = rotateTopLanes(s.topLit, side);
    if (s.flow === 'ballReady') {
      s.skillLane = ((s.skillLane - 1 + (side === 'left' ? 2 : 1)) % 3) + 1;
      showPlunge(core);
    }
  } else if (s.flow === 'bonus') {
    skipBonus(core);
  } else if (s.flow === 'hiscore') {
    entryLetter(core, side === 'left' ? -1 : 1);
  }
}

function plunge(core: RulesCore, pressed: boolean): void {
  if (core.state.flow === 'hiscore') {
    if (pressed) entryConfirm(core);
    return;
  }
  if (pressed) {
    if (!core.inBall() || !core.isSwitchClosed(SW.shooter) || core.plungerCharging) return;
    core.plungerCharging = true;
    core.effect({ type: 'phys', cmd: { type: 'plungerCharge', on: true } });
    core.sound('sfx.plunger.pull', 490);
  } else if (core.plungerCharging) {
    core.plungerCharging = false;
    core.effect({ type: 'phys', cmd: { type: 'plungerCharge', on: false } });
    core.sound('sfx.plunger.release', 490);
  }
}

function nudge(core: RulesCore, pressed: boolean, dx: number, dy: number): void {
  if (!pressed || !core.inBall()) return;
  core.effect({ type: 'phys', cmd: { type: 'nudge', dx, dy } });
  core.effect({ type: 'shake', amount: 1 });
  const s = core.state;
  if (s.tilted) return;
  // The warning test uses the meter as it was before this nudge.
  const warn = s.tiltMeter >= TILT_WARN_LEVEL;
  s.tiltMeter += TILT_PER_NUDGE;
  if (!warn) return;
  s.tiltWarnings++;
  if (s.tiltWarnings >= TILT_WARNINGS) {
    tilt(core);
    return;
  }
  core.sound('sfx.tilt.warn');
  core.dmd('danger', { n: s.tiltWarnings }, 3, 1500);
}

export function decayTilt(core: RulesCore, steps: number): void {
  const s = core.state;
  if (s.tiltMeter > 0) s.tiltMeter = Math.max(0, s.tiltMeter - (TILT_DECAY_PER_S * steps) / STEP_HZ);
}

/** TILTED: power off, flippers released, mode ended, no ball save; the ball drains without bonus. */
export function tilt(core: RulesCore): void {
  const s = core.state;
  s.tilted = true;
  s.ballSaveEndStep = NEVER;
  core.effect({ type: 'phys', cmd: { type: 'setPower', on: false } });
  core.effect({ type: 'phys', cmd: { type: 'flipper', id: EL.flipperL, on: false } });
  core.effect({ type: 'phys', cmd: { type: 'flipper', id: EL.flipperR, on: false } });
  core.sound('sfx.tilt');
  core.dmd('tilt', {}, 3, 3000);
  core.endMode('tilt');
  core.cancelTimers('ball');
  for (const device of core.held.keys()) {
    if (!core.hasPendingKick(device)) core.kickSaucer(device, SAUCER_KICK_MS);
  }
}
