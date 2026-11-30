import type { LampSetting, PhysEvent } from '../../core/events';
import type { LampId } from '../../core/ids';
import { msToSteps } from '../../core/units';
import type { RulesContext } from '../context';
import type { Mode } from '../mode';
import { DROP_RESET_MS, POINTS, SAUCER_KICK_MS } from '../scoring';
import type { GameState } from '../state';
import { EL, LAMP, SW, SWITCH_X } from '../tableIds';

export const LOCK_POINTS = 10_000;
export const LOCKS_FOR_MULTIBALL = 3;
export const JACKPOT_BASE = 100_000;
export const JACKPOT_STEP = 25_000;
export const SUPER_JACKPOT = 500_000;
export const MULTIBALL_BALL_SAVE_MS = 12_000;
export const MULTIBALL_GI_OFF_MS = 1_500;
/** Ball release times after the start: the Vault ball first, then two new balls. */
export const MULTIBALL_RELEASE_MS = [1_500, 3_000, 4_500] as const;

export const FLASHERS: readonly LampId[] = [LAMP.flashVault, LAMP.flashRamp, LAMP.flashBumpers];
export const ON: LampSetting = { mode: 'on' };
export const OFF: LampSetting = { mode: 'off' };
export const blink = (hz: number): LampSetting => ({ mode: 'blink', hz });
export const pulse = (hz: number): LampSetting => ({ mode: 'pulse', hz });

export function isClosing(e: PhysEvent, id: string): boolean {
  return e.type === 'switch' && e.closed && e.id === id;
}

export function fireFlashers(ctx: RulesContext, ms: number): void {
  for (const id of FLASHERS) ctx.flasher(id, ms);
}

/**
 * Drop targets while a big mode runs: they score but never light the lock, and the bank is raised
 * again 1 s after it is complete so the Vault stays reachable. Returns true if `e` was a drop hit.
 */
export function consumeDrop(ctx: RulesContext, e: PhysEvent): boolean {
  if (e.type !== 'switch' || !e.closed) return false;
  const i = SW.drops.indexOf(e.id);
  if (i < 0) return false;
  const s = ctx.state;
  ctx.score(POINTS.drop);
  ctx.sound('sfx.drop.down', SWITCH_X[e.id]);
  s.targetsThisBall++;
  const wasDown = s.dropsDown[i] === true;
  s.dropsDown[i] = true;
  // Only the hit that completes the bank schedules the reset, so repeats cannot stack timers.
  if (!wasDown && s.dropsDown.every(Boolean)) ctx.after(DROP_RESET_MS, () => ctx.resetDrops());
  return true;
}

/**
 * Ball lock while no mode is active. Lives in the multiball mode because the lock only exists
 * when multiball is registered. Returns true if the event was consumed.
 */
function lockIdle(ctx: RulesContext, e: PhysEvent): boolean {
  const s = ctx.state;
  if (!isClosing(e, SW.saucerVault) || !s.lockLit) return false;
  if (s.ballsLocked + 1 >= LOCKS_FOR_MULTIBALL) {
    s.ballsLocked = LOCKS_FOR_MULTIBALL;
    s.lockLit = false;
    // The ball stays in the saucer; multiball releases it. Never trap it if the start fails.
    if (!ctx.startMode('multiball')) ctx.kickSaucer(EL.saucerVault, SAUCER_KICK_MS);
    return true;
  }
  s.ballsLocked++;
  s.lockLit = false;
  const ball = ctx.heldBall(EL.saucerVault);
  ctx.resetDrops();
  ctx.sound('sting.lock');
  ctx.flasher(LAMP.flashVault, 400);
  ctx.dmd('lock', { n: s.ballsLocked }, 2, 2000);
  ctx.score(LOCK_POINTS);
  if (ball === undefined) {
    // No captured ball reported: nothing to swap, so just eject whatever is there.
    ctx.kickSaucer(EL.saucerVault, SAUCER_KICK_MS);
  } else {
    ctx.removeBall(ball);
    ctx.spawnBall();
  }
  return true;
}

/** Jackpot shots in lamp order: left orbit, ramp, right orbit. */
const JACKPOT_LAMPS: readonly (readonly LampId[])[] = [
  [LAMP.orbitL],
  [LAMP.rampJackpot, LAMP.ramp],
  [LAMP.orbitR],
];

interface MultiballLocal {
  lit: boolean[];
  superLit: boolean;
  /** Jackpots collected in this multiball; sets the next jackpot value. */
  collected: number;
  /** All three balls are out; only then can one ball remaining end the mode. */
  released: boolean;
  giOnStep: number;
  /** Last step seen in onTick; `lamps` gets no context, so it reads time from here. */
  step: number;
}

function freshMultiball(step: number): MultiballLocal {
  return {
    lit: [true, true, true],
    superLit: false,
    collected: 0,
    released: false,
    giOnStep: step + msToSteps(MULTIBALL_GI_OFF_MS),
    step,
  };
}

class Multiball implements Mode {
  readonly id = 'multiball' as const;
  /**
   * Mode-local state per machine, keyed by its GameState, so one shared instance (BIG_MODES) can
   * serve several machines without leaking state between them.
   */
  private readonly local = new WeakMap<Readonly<GameState>, MultiballLocal>();

  private of(s: Readonly<GameState>): MultiballLocal {
    let m = this.local.get(s);
    if (!m) {
      m = { ...freshMultiball(0), giOnStep: 0 };
      this.local.set(s, m);
    }
    return m;
  }

  canStart(): boolean {
    return false;
  }

  onEnter(ctx: RulesContext): void {
    const s = ctx.state;
    const m = freshMultiball(ctx.step);
    this.local.set(s, m);
    s.multiballsPlayed++;
    s.lockLit = false;
    s.modeEndsAtStep = 0;
    ctx.music('multiball');
    ctx.sound('sting.multiball');
    ctx.dmd('multiball', { name: 'SUN VAULT MULTIBALL' }, 2, 3000);
    fireFlashers(ctx, MULTIBALL_GI_OFF_MS);
    ctx.startBallSave(MULTIBALL_BALL_SAVE_MS);
    ctx.resetDrops();
    const [vault, second, third] = MULTIBALL_RELEASE_MS;
    ctx.kickSaucer(EL.saucerVault, vault);
    ctx.after(second, () => ctx.spawnBall(), { keep: false });
    ctx.after(
      third,
      () => {
        ctx.spawnBall();
        ctx.state.ballsLocked = 0;
        m.released = true;
      },
      { keep: false },
    );
    this.updateShots(ctx);
  }

  onEvent(ctx: RulesContext, e: PhysEvent): boolean {
    if (consumeDrop(ctx, e)) return true;
    if (e.type !== 'switch' || !e.closed) return false;
    switch (e.id) {
      case SW.orbitL:
        if (ctx.isOrbitShot(SW.orbitL)) this.collect(ctx, 0);
        return false;
      case SW.rampMade:
        this.collect(ctx, 1);
        return false;
      case SW.orbitR:
        if (ctx.isOrbitShot(SW.orbitR)) this.collect(ctx, 2);
        return false;
      case SW.saucerVault:
        this.vault(ctx);
        return true;
      default:
        return false;
    }
  }

  onTick(ctx: RulesContext): void {
    const m = this.of(ctx.state);
    m.step = ctx.step;
    if (m.released && ctx.state.ballsInPlay <= 1) ctx.endMode('complete');
  }

  onExit(ctx: RulesContext): void {
    const s = ctx.state;
    s.ballsLocked = 0;
    s.lockLit = false;
    this.of(s).giOnStep = 0;
    ctx.resetDrops();
    if (s.missionsDone.every(Boolean)) s.wizardReady = true;
  }

  lamps(s: Readonly<GameState>, out: Map<LampId, LampSetting>): void {
    const m = this.of(s);
    for (const [i, ids] of JACKPOT_LAMPS.entries()) {
      if (m.lit[i]) for (const id of ids) out.set(id, blink(6));
    }
    if (m.superLit) out.set(LAMP.vault, pulse(3));
    for (const id of LAMP.locks) out.set(id, ON);
    if (m.step < m.giOnStep) for (const id of LAMP.gi) out.set(id, OFF);
  }

  private collect(ctx: RulesContext, i: number): void {
    const m = this.of(ctx.state);
    if (!m.lit[i]) return;
    m.lit[i] = false;
    const points = JACKPOT_BASE + JACKPOT_STEP * m.collected;
    m.collected++;
    ctx.score(points);
    ctx.sound('sting.jackpot');
    ctx.dmd('jackpot', { points }, 2, 1500);
    fireFlashers(ctx, 300);
    if (!m.lit.some(Boolean)) m.superLit = true;
    this.updateShots(ctx);
  }

  private vault(ctx: RulesContext): void {
    const m = this.of(ctx.state);
    if (!m.superLit) {
      ctx.score(LOCK_POINTS);
      ctx.kickSaucer(EL.saucerVault, SAUCER_KICK_MS);
      return;
    }
    m.superLit = false;
    m.lit = [true, true, true];
    ctx.score(SUPER_JACKPOT);
    ctx.sound('sting.super');
    ctx.dmd('superJackpot', { points: SUPER_JACKPOT }, 2, 2500);
    fireFlashers(ctx, 800);
    ctx.kickSaucer(EL.saucerVault, 1200);
    this.updateShots(ctx);
  }

  private updateShots(ctx: RulesContext): void {
    const m = this.of(ctx.state);
    ctx.state.modeShotsLeft = m.superLit ? 1 : m.lit.filter(Boolean).length;
  }

  onIdleEvent(ctx: RulesContext, e: PhysEvent): boolean {
    return lockIdle(ctx, e);
  }
}

export function createMultiball(): Mode {
  return new Multiball();
}
