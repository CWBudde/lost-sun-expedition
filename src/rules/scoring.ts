import type { ElementId, SwitchId } from '../core/ids';
import { msToSteps } from '../core/units';
import type { RulesContext } from './context';
import type { Triple } from './state';
import { EL, LAMP, SAUCER_X, SW, SWITCH_X } from './tableIds';

/** Point values from the Scoring table in docs/table-design.md. */
export const POINTS = {
  sling: 110,
  bumperBase: 1_000,
  bumperStep: 500,
  bumperHitsPerLevel: 30,
  bumperMaxLevel: 4,
  spinner: 500,
  spinnerLit: 2_500,
  inlane: 2_000,
  outlane: 10_000,
  topLane: 3_000,
  sunComplete: 25_000,
  standup: 5_000,
  digComplete: 30_000,
  drop: 7_500,
  bankComplete: 40_000,
  orbit: 15_000,
  ramp: 20_000,
  comboStep: 5_000,
  comboMax: 30_000,
  saucer: 10_000,
} as const;

export const SPINNER_WINDOW_MS = 20_000;
export const COMBO_WINDOW_MS = 6_000;
export const SAUCER_KICK_MS = 500;
export const DROP_RESET_MS = 1_000;

function x(id: SwitchId): number | undefined {
  return SWITCH_X[id];
}

function allTrue(t: Triple<boolean>): boolean {
  return t[0] && t[1] && t[2];
}

/** Base scoring for a closing switch (saucers and the shooter lane are handled elsewhere). */
export function scoreSwitch(ctx: RulesContext, id: SwitchId): void {
  const s = ctx.state;
  switch (id) {
    case SW.slingL:
    case SW.slingR:
      ctx.score(POINTS.sling);
      ctx.sound('sfx.sling', x(id));
      return;
    case SW.inlaneL:
      s.spinnerWindowEndStep = ctx.step + msToSteps(SPINNER_WINDOW_MS);
      ctx.score(POINTS.inlane);
      ctx.sound('sfx.rollover', x(id));
      return;
    case SW.inlaneR:
      ctx.score(POINTS.inlane);
      ctx.sound('sfx.rollover', x(id));
      return;
    case SW.outlaneL:
    case SW.outlaneR:
      ctx.score(POINTS.outlane);
      ctx.sound('sfx.rollover', x(id));
      return;
    case SW.orbitL:
    case SW.orbitR:
      ctx.sound('sfx.rollover', x(id));
      if (ctx.isOrbitShot(id)) {
        ctx.score(POINTS.orbit);
        s.orbitsThisBall++;
        combo(ctx);
      }
      return;
    case SW.rampEnter:
      ctx.sound('sfx.ramp.enter', x(id));
      return;
    case SW.rampMade:
      ctx.score(POINTS.ramp);
      ctx.sound('sfx.rollover', x(id));
      ctx.flasher(LAMP.flashRamp, 150);
      s.rampsThisBall++;
      combo(ctx);
      return;
  }
  const bumper = SW.bumpers.indexOf(id);
  if (bumper >= 0) {
    scoreBumper(ctx, id);
    return;
  }
  const top = SW.top.indexOf(id);
  if (top >= 0) {
    scoreTopLane(ctx, top, id);
    return;
  }
  const standup = SW.standups.indexOf(id);
  if (standup >= 0) {
    scoreStandup(ctx, standup, id);
    return;
  }
  const drop = SW.drops.indexOf(id);
  if (drop >= 0) {
    scoreDrop(ctx, drop, id);
    return;
  }
}

function scoreBumper(ctx: RulesContext, id: SwitchId): void {
  const s = ctx.state;
  const level = Math.min(POINTS.bumperMaxLevel, Math.floor(s.bumperHits / POINTS.bumperHitsPerLevel));
  ctx.score(POINTS.bumperBase + POINTS.bumperStep * level);
  ctx.sound('sfx.bumper', x(id));
  ctx.flasher(LAMP.flashBumpers, 80);
  s.bumperHits++;
  const next = Math.floor(s.bumperHits / POINTS.bumperHitsPerLevel);
  if (next > level && next <= POINTS.bumperMaxLevel) {
    ctx.dmd(
      'message',
      { text: `BUMPERS LEVEL ${next}`, sub: POINTS.bumperBase + POINTS.bumperStep * next },
      1,
      1500,
    );
  }
}

export function scoreSpinner(ctx: RulesContext): void {
  const lit = ctx.step <= ctx.state.spinnerWindowEndStep;
  ctx.score(lit ? POINTS.spinnerLit : POINTS.spinner);
  ctx.sound('sfx.spinner', x(SW.spinner));
}

function scoreTopLane(ctx: RulesContext, lane: number, id: SwitchId): void {
  const s = ctx.state;
  ctx.score(POINTS.topLane);
  ctx.sound('sfx.rollover', x(id));
  s.topLit[lane] = true;
  if (!allTrue(s.topLit)) return;
  ctx.score(POINTS.sunComplete);
  ctx.addBonusX(1);
  s.topLit = [false, false, false];
  ctx.dmd('message', { text: 'S-U-N COMPLETE', sub: `BONUS ${s.bonusX}X` }, 1, 2000);
}

/** Flipper presses shift the lit top lanes: left press moves them one lane left, with wrap. */
export function rotateTopLanes(t: Triple<boolean>, dir: 'left' | 'right'): Triple<boolean> {
  const [a, b, c] = t;
  return dir === 'left' ? [b, c, a] : [c, a, b];
}

function scoreStandup(ctx: RulesContext, i: number, id: SwitchId): void {
  const s = ctx.state;
  ctx.score(POINTS.standup);
  ctx.sound('sfx.standup', x(id));
  s.targetsThisBall++;
  s.dig[i] = true;
  if (!allTrue(s.dig)) return;
  ctx.score(POINTS.digComplete);
  s.dig = [false, false, false];
  s.mapReady = true;
  ctx.dmd('message', { text: 'MAP ROOM OPEN' }, 1, 2000);
}

function scoreDrop(ctx: RulesContext, i: number, id: SwitchId): void {
  const s = ctx.state;
  ctx.score(POINTS.drop);
  ctx.sound('sfx.drop.down', x(id));
  s.targetsThisBall++;
  s.dropsDown[i] = true;
  if (!allTrue(s.dropsDown)) return;
  ctx.score(POINTS.bankComplete);
  if (s.activeMode === null) {
    s.lockLit = true;
    ctx.flasher(LAMP.flashVault, 500);
    ctx.sound('sfx.vault.open', 239);
    ctx.dmd('message', { text: 'SUN GATE OPEN', sub: 'LOCK IS LIT' }, 1, 2000);
  }
  // Without a multiball mode nothing else would ever raise the bank again.
  if (!ctx.hasMode('multiball')) ctx.after(DROP_RESET_MS, () => ctx.resetDrops(), { keep: true });
}

/** A ramp or counted orbit: extends the combo chain if within 6 s of the previous one. */
function combo(ctx: RulesContext): void {
  const s = ctx.state;
  if (ctx.step - s.lastShotStep <= msToSteps(COMBO_WINDOW_MS)) {
    s.comboChain++;
    const points = Math.min(POINTS.comboMax, POINTS.comboStep * s.comboChain);
    ctx.score(points);
    ctx.dmd('message', { text: 'COMBO', sub: points }, 1, 1500);
  } else {
    s.comboChain = 0;
  }
  s.lastShotStep = ctx.step;
}

export function saucerDevice(id: SwitchId): ElementId | undefined {
  if (id === SW.saucerMap) return EL.saucerMap;
  if (id === SW.saucerVault) return EL.saucerVault;
  return undefined;
}

/**
 * Base saucer handling: 10,000, a lit extra ball at the Map Room, then either a mode start
 * (`tryStartMode` returns true and owns the kick) or an eject after 0.5 s.
 */
export function scoreSaucer(ctx: RulesContext, device: ElementId, tryStartMode: () => boolean): void {
  ctx.score(POINTS.saucer);
  ctx.sound('sfx.saucer.in', SAUCER_X[device]);
  if (device === EL.saucerMap) {
    if (ctx.state.extraBallLit) ctx.awardExtraBall();
    if (tryStartMode()) return;
  }
  ctx.kickSaucer(device, SAUCER_KICK_MS);
}
