import { msToSteps } from '../core/units';
import type { RulesCore } from './context';
import { endGame } from './endgame';
import { type BonusLine, resetForBall, resetForGame } from './state';
import { EL } from './tableIds';

export const BALLS_PER_GAME = 3;
export const BALL_SAVE_MS = 10_000;
export const SKILL_WINDOW_MS = 5_000;
export const SKILL_BASE = 75_000;
export const SKILL_STEP = 25_000;
export const BONUS_MAX_MS = 4_000;
export const BONUS_POINTS = { ramp: 5_000, orbit: 3_000, target: 1_000, mission: 25_000 } as const;

/** GAME_START: reset everything, arm the kickback, raise the bank and serve ball 1. */
export function startGame(core: RulesCore): void {
  core.cancelTimers('all');
  core.held.clear();
  core.autoLaunchPending = 0;
  resetForGame(core.state);
  core.effect({ type: 'phys', cmd: { type: 'setPower', on: true } });
  core.effect({ type: 'phys', cmd: { type: 'setKickback', id: EL.kickback, armed: true } });
  for (const id of EL.drops) core.effect({ type: 'phys', cmd: { type: 'setDropTarget', id, up: true } });
  core.music('normal');
  serveBall(core);
}

/** BALL_READY: per-ball reset, pick the flashing skill lane, put a ball in the shooter lane. */
export function serveBall(core: RulesCore): void {
  const s = core.state;
  if (s.tilted) core.effect({ type: 'phys', cmd: { type: 'setPower', on: true } });
  resetForBall(s);
  s.skillLane = core.rng.int(3) + 1;
  core.setFlow('ballReady');
  core.serve(false);
  showPlunge(core);
}

export function showPlunge(core: RulesCore): void {
  core.dmd('plunge', { lane: core.state.skillLane }, 0, 0);
}

export function onShooterClosed(core: RulesCore): void {
  core.onShooterClosed();
  // A weak plunge rolled back: the player may pick the lane again.
  if (core.state.flow === 'skillWindow' && !core.state.playStarted) {
    core.setFlow('ballReady');
    showPlunge(core);
  }
}

/** The plunge: SKILL_WINDOW runs 5 s from sw.shooter opening. */
export function onShooterOpen(core: RulesCore): void {
  if (core.state.flow !== 'ballReady') return;
  core.setFlow('skillWindow');
  core.state.skillWindowEndStep = core.step + msToSteps(SKILL_WINDOW_MS);
}

/** First playfield switch of the ball: switch to the score display and start the ball save. */
export function markPlayStarted(core: RulesCore): void {
  const s = core.state;
  if (s.playStarted || s.tilted) return;
  s.playStarted = true;
  core.startBallSave(BALL_SAVE_MS);
  core.dmd('score', {}, 0, 0);
}

/** Any top lane ends the skill window; the flashing lane within 5 s is the skill shot. */
export function onTopLane(core: RulesCore, laneIndex: number): void {
  const s = core.state;
  if (s.flow !== 'skillWindow') return;
  if (core.step <= s.skillWindowEndStep && laneIndex + 1 === s.skillLane && !s.tilted) {
    const points = SKILL_BASE + SKILL_STEP * s.skillShotsThisGame;
    core.score(points);
    s.skillShotsThisGame++;
    core.addBonusX(1);
    core.sound('sting.skill');
    core.dmd('skillShot', { points }, 2, 2000);
  }
  core.setFlow('play');
}

export function tickBall(core: RulesCore): void {
  const s = core.state;
  if (s.flow === 'skillWindow' && core.step > s.skillWindowEndStep) core.setFlow('play');
  else if (s.flow === 'bonus') tickBonus(core);
}

/** After a drained ball was counted (and the active mode saw it): save, re-serve or end the ball. */
export function afterDrain(core: RulesCore): void {
  const s = core.state;
  if (!core.inBall()) return;
  if (s.tilted) {
    if (s.ballsInPlay === 0) endBall(core);
    return;
  }
  if (!s.playStarted) {
    // Lost before touching a playfield switch: not a real ball, serve it again.
    if (s.ballsInPlay === 0) {
      core.serve(false);
      core.setFlow('ballReady');
      showPlunge(core);
    }
    return;
  }
  if (core.ballSaveApplies()) {
    core.spawnBall();
    core.dmd('ballSaved', {}, 3, 1500);
    return;
  }
  core.sound('sfx.drain');
  if (s.ballsInPlay === 0) endBall(core);
}

/** DRAIN with no balls left: end the mode, drop ball timers, count the bonus (unless tilted). */
export function endBall(core: RulesCore): void {
  core.endMode('drain');
  core.cancelTimers('ball');
  core.autoLaunchPending = 0;
  if (core.state.tilted) finishBall(core);
  else startBonus(core);
}

export function bonusLines(core: RulesCore): { lines: BonusLine[]; award: number } {
  const s = core.state;
  const missions = s.missionsDone.filter(Boolean).length;
  const rows: [string, number][] = [
    [`${s.rampsThisBall} RAMPS`, s.rampsThisBall * BONUS_POINTS.ramp],
    [`${s.orbitsThisBall} ORBITS`, s.orbitsThisBall * BONUS_POINTS.orbit],
    [`${s.targetsThisBall} TARGETS`, s.targetsThisBall * BONUS_POINTS.target],
    [`${missions} MISSIONS`, missions * BONUS_POINTS.mission],
  ];
  const lines: BonusLine[] = [];
  let total = 0;
  for (const [label, value] of rows) {
    total += value;
    lines.push({ label, value, total });
  }
  const award = total * s.bonusX;
  lines.push({ label: 'BONUS X', value: s.bonusX, total: award });
  return { lines, award };
}

function startBonus(core: RulesCore): void {
  const { lines, award } = bonusLines(core);
  core.setFlow('bonus');
  core.state.bonus = { lines, next: 0, nextStep: core.step, award };
  tickBonus(core);
}

function tickBonus(core: RulesCore): void {
  const b = core.state.bonus;
  if (!b) return;
  const lineMs = BONUS_MAX_MS / b.lines.length;
  while (core.state.bonus === b && core.step >= b.nextStep) {
    const line = b.lines[b.next];
    if (!line) {
      awardBonus(core);
      return;
    }
    core.dmd('bonus', { label: line.label, value: line.value, total: line.total }, 3, lineMs);
    core.sound('sfx.bonus.tick');
    b.next++;
    b.nextStep += msToSteps(lineMs);
  }
}

/** A flipper press during the count awards the bonus at once. */
export function skipBonus(core: RulesCore): void {
  if (core.state.flow === 'bonus' && core.state.bonus) awardBonus(core);
}

function awardBonus(core: RulesCore): void {
  const s = core.state;
  s.score += s.bonus?.award ?? 0;
  s.bonus = null;
  finishBall(core);
}

/** Next ball, shoot again, or the end of the game. */
function finishBall(core: RulesCore): void {
  const s = core.state;
  if (s.extraBalls > 0) {
    s.extraBalls--;
    serveBall(core);
    core.dmd('message', { text: 'SHOOT AGAIN' }, 2, 2000);
  } else if (s.ballNo < BALLS_PER_GAME) {
    s.ballNo++;
    serveBall(core);
  } else {
    if (s.tilted) core.effect({ type: 'phys', cmd: { type: 'setPower', on: true } });
    s.tilted = false;
    endGame(core);
  }
}
