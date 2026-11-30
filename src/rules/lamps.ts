import type { LampSetting } from '../core/events';
import type { LampId } from '../core/ids';
import { msToSteps } from '../core/units';
import type { RulesCore } from './context';
import type { ModeRegistry } from './mode';
import { COMBO_WINDOW_MS } from './scoring';
import { ALL_LAMPS, LAMP, LAMP_POS } from './tableIds';

const OFF: LampSetting = { mode: 'off' };
const ON: LampSetting = { mode: 'on' };
const blink = (hz = 4): LampSetting => ({ mode: 'blink', hz });
const pulse = (hz = 2): LampSetting => ({ mode: 'pulse', hz });
const onIf = (b: boolean): LampSetting => (b ? ON : OFF);

/** Attract chase: horizontal bands moving bottom to top. */
const CHASE_BAND_MM = 120;
const CHASE_FRAME_MS = 120;
const CHASE_FRAMES = 11;

function attractLamps(step: number, out: Map<LampId, LampSetting>): void {
  const frame = Math.floor(step / msToSteps(CHASE_FRAME_MS)) % CHASE_FRAMES;
  for (const [id, , y] of LAMP_POS) out.set(id, onIf(Math.floor(y / CHASE_BAND_MM) === frame));
  for (const id of LAMP.gi) out.set(id, ON);
}

/** Lamp settings derived from the rules state, before mode overrides. */
export function baseLamps(core: RulesCore, out: Map<LampId, LampSetting>): void {
  const s = core.state;
  const step = core.step;
  const ballSave = core.inBall() && s.playStarted && step <= s.ballSaveEndStep;
  out.set(LAMP.shootAgain, ballSave ? blink() : onIf(s.extraBalls > 0));
  out.set(LAMP.kickback, onIf(s.kickbackLit));
  out.set(LAMP.inlaneL, ON);
  out.set(LAMP.inlaneR, ON);
  for (const [i, id] of LAMP.bonusX.entries()) out.set(id, onIf(s.bonusX >= i + 2));
  for (const [i, id] of LAMP.missions.entries()) out.set(id, onIf(s.missionsDone[i] === true));
  out.set(LAMP.wizard, s.wizardReady ? blink() : OFF);
  const comboLive = step - s.lastShotStep <= msToSteps(COMBO_WINDOW_MS);
  for (const id of [LAMP.orbitL, LAMP.orbitR, LAMP.ramp]) out.set(id, comboLive ? pulse(3) : OFF);
  out.set(LAMP.mapReady, s.mapReady ? blink() : OFF);
  out.set(LAMP.mapExtraBall, onIf(s.extraBallLit));
  out.set(LAMP.rampJackpot, OFF);
  for (const [i, id] of LAMP.drops.entries()) out.set(id, onIf(s.dropsDown[i] === true));
  for (const [i, id] of LAMP.locks.entries()) out.set(id, onIf(i < s.ballsLocked));
  out.set(LAMP.vault, s.lockLit ? blink() : OFF);
  for (const [i, id] of LAMP.dig.entries()) out.set(id, onIf(s.dig[i] === true));
  out.set(LAMP.spinner, step <= s.spinnerWindowEndStep ? blink(6) : OFF);
  const skill = s.flow === 'ballReady' || s.flow === 'skillWindow';
  for (const [i, id] of LAMP.top.entries())
    out.set(id, skill && s.skillLane === i + 1 ? blink(6) : onIf(s.topLit[i] === true));
  for (const id of LAMP.bumpers) out.set(id, ON);
  for (const id of LAMP.gi) out.set(id, ON);
}

function same(a: LampSetting | undefined, b: LampSetting): boolean {
  return a !== undefined && a.mode === b.mode && (a.hz ?? 0) === (b.hz ?? 0);
}

/** Derives the full lamp picture every tick and emits only the lamps that changed. */
export class LampDriver {
  readonly current = new Map<LampId, LampSetting>();

  update(core: RulesCore, modes: ModeRegistry): void {
    const s = core.state;
    const next = new Map<LampId, LampSetting>();
    if (s.flow === 'attract') attractLamps(core.step, next);
    else if (s.tilted) for (const id of ALL_LAMPS) next.set(id, OFF);
    else {
      baseLamps(core, next);
      modes.lamps(s, next);
    }
    for (const [id, setting] of next) {
      if (same(this.current.get(id), setting)) continue;
      this.current.set(id, setting);
      core.effect(
        setting.hz === undefined
          ? { type: 'lamp', id, mode: setting.mode }
          : { type: 'lamp', id, mode: setting.mode, hz: setting.hz },
      );
    }
  }
}
