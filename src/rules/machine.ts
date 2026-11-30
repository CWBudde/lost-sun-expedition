import type { ActionEvent, GamePhase, GameView, PhysEvent } from '../core/events';
import type { ElementId, ModeId, SwitchId } from '../core/ids';
import { createRng } from '../core/rng';
import type { RulesMachine } from '../core/types';
import { stepsToMs } from '../core/units';
import { afterDrain, markPlayStarted, onShooterClosed, onShooterOpen, onTopLane, tickBall } from './ballflow';
import { RulesCore } from './context';
import { enterAttract, tickEndgame } from './endgame';
import { decayTilt, handleAction } from './input';
import { LampDriver } from './lamps';
import { DEFAULT_SAUCER_HOLD_MS, type Mode, type ModeExitReason, ModeRegistry } from './mode';
import { SAUCER_KICK_MS, saucerDevice, scoreSaucer, scoreSpinner, scoreSwitch } from './scoring';
import { createGameState, DEFAULT_HIGH_SCORES, type GameState, type HighScore } from './state';
import { EL, SW } from './tableIds';

export interface RulesOptions {
  /** Seed for the rules' deterministic randomness (skill lane). */
  seed?: number;
  /** Modes in priority order: on a Map Room start the first whose canStart is true wins. */
  modes?: readonly Mode[];
  /** Top 5 high scores; defaults to the design doc's table. */
  highScores?: readonly HighScore[];
}

/** Spinner spins that relight a used kickback. */
export const KICKBACK_RELIGHT_SPINS = 40;

export function createRules(opts: RulesOptions = {}): RulesMachine {
  return new Machine(opts);
}

class Machine implements RulesMachine {
  private readonly state: GameState;
  private readonly core: RulesCore;
  private readonly modes: ModeRegistry;
  private readonly lamps = new LampDriver();
  private lastTick: number | null = null;

  constructor(opts: RulesOptions) {
    this.state = createGameState(opts.highScores ?? DEFAULT_HIGH_SCORES);
    this.modes = new ModeRegistry(opts.modes);
    this.core = new RulesCore(this.state, createRng(opts.seed ?? 1), {
      startMode: (id) => this.startMode(id),
      endMode: (reason) => this.endMode(reason),
      hasMode: (id) => this.modes.has(id),
    });
    enterAttract(this.core);
    this.lamps.update(this.core, this.modes);
  }

  handle(e: PhysEvent | ActionEvent): void {
    if (e.type === 'action') handleAction(this.core, e.action, e.pressed);
    else this.handlePhys(e);
  }

  tick(step: number): void {
    const core = this.core;
    const s = this.state;
    const steps = this.lastTick === null ? 1 : Math.max(0, step - this.lastTick);
    this.lastTick = step;
    core.step = step;
    decayTilt(core, steps);
    core.runTimers();
    core.runKicks();
    if (s.activeMode !== null && s.modeEndsAtStep > 0) {
      // The mode clock stands still while a saucer holds a ball (title cards, awards).
      if (core.isSaucerHolding()) s.modeEndsAtStep += steps;
      else if (step >= s.modeEndsAtStep) this.endMode('timeout');
    }
    this.modes.tick(core);
    tickBall(core);
    tickEndgame(core);
    this.lamps.update(core, this.modes);
  }

  drainEffects() {
    return this.core.drainEffects();
  }

  view(): GameView {
    const s = this.state;
    const core = this.core;
    const timed = s.activeMode !== null && s.modeEndsAtStep > 0;
    return {
      phase: phaseOf(s),
      tilted: s.tilted,
      ballNo: s.ballNo,
      score: s.score,
      bonusX: s.bonusX,
      mode: s.activeMode,
      modeMs: timed ? Math.max(0, stepsToMs(s.modeEndsAtStep - core.step)) : 0,
      modeShotsLeft: s.modeShotsLeft,
      ballSaveMs: core.inBall() && s.playStarted ? Math.max(0, stepsToMs(s.ballSaveEndStep - core.step)) : 0,
      ballsLocked: s.ballsLocked,
      ballsInPlay: s.ballsInPlay,
      extraBalls: s.extraBalls,
      lamps: new Map(this.lamps.current),
    };
  }

  private handlePhys(e: PhysEvent): void {
    const core = this.core;
    const s = this.state;
    core.step = Math.max(core.step, e.step);
    switch (e.type) {
      case 'switch':
        this.onSwitch(e.id, e.closed, e);
        return;
      case 'spinner':
        if (!core.inBall()) return;
        markPlayStarted(core);
        this.countKickbackSpin();
        if (!s.tilted && !this.modes.routeEvent(core, e)) scoreSpinner(core);
        return;
      case 'hit':
        if (e.kind === 'kickback') this.kickbackFired(e.x);
        if (core.inBall()) this.modes.routeEvent(core, e);
        return;
      case 'captured':
        core.held.set(e.device, e.ball);
        if (s.tilted && !core.hasPendingKick(e.device)) core.kickSaucer(e.device, SAUCER_KICK_MS);
        if (core.inBall()) this.modes.routeEvent(core, e);
        return;
      case 'drained':
        core.forgetBall(e.ball);
        if (core.inBall()) this.modes.routeEvent(core, e);
        afterDrain(core);
        return;
      default:
        if (core.inBall()) this.modes.routeEvent(core, e);
    }
  }

  private onSwitch(id: SwitchId, closed: boolean, e: PhysEvent): void {
    const core = this.core;
    const s = this.state;
    core.setSwitch(id, closed);
    if (id === SW.shooter) {
      if (closed) onShooterClosed(core);
      else onShooterOpen(core);
      return;
    }
    if (!core.inBall()) return;
    if (!closed) {
      this.modes.routeEvent(core, e);
      return;
    }
    markPlayStarted(core);
    const lane = SW.top.indexOf(id);
    if (lane >= 0) onTopLane(core, lane);
    const device = saucerDevice(id);
    if (s.tilted) {
      if (device) core.kickSaucer(device, SAUCER_KICK_MS);
    } else if (!this.modes.routeEvent(core, e)) {
      if (device) scoreSaucer(core, device, () => this.startFromSaucer(device));
      else scoreSwitch(core, id);
    }
    // Recorded after scoring so isOrbitShot compares against the other switch's previous close.
    if (id === SW.orbitL) s.orbitCloseStep[0] = core.step;
    else if (id === SW.orbitR) s.orbitCloseStep[1] = core.step;
  }

  private startFromSaucer(device: ElementId): boolean {
    const mode = this.modes.firstStartable(this.state);
    if (!mode) return false;
    this.core.kickSaucer(device, mode.saucerHoldMs ?? DEFAULT_SAUCER_HOLD_MS);
    this.modes.start(this.core, mode);
    return true;
  }

  private startMode(id: ModeId): boolean {
    const mode = this.modes.get(id);
    if (!mode || this.state.activeMode !== null || this.state.tilted || !this.core.inBall()) return false;
    this.modes.start(this.core, mode);
    return true;
  }

  private endMode(reason: ModeExitReason): void {
    const core = this.core;
    if (!this.modes.exit(core, reason)) return;
    // A mode that held a ball and forgot to release it must not trap it.
    for (const device of core.held.keys()) {
      if (!core.hasPendingKick(device)) core.kickSaucer(device, SAUCER_KICK_MS);
    }
    if (reason !== 'drain' && reason !== 'tilt' && core.inBall()) core.music('normal');
  }

  private countKickbackSpin(): void {
    const s = this.state;
    if (s.kickbackLit || s.tilted) return;
    s.kickbackSpins++;
    if (s.kickbackSpins < KICKBACK_RELIGHT_SPINS) return;
    s.kickbackLit = true;
    s.kickbackSpins = 0;
    this.core.effect({ type: 'phys', cmd: { type: 'setKickback', id: EL.kickback, armed: true } });
    this.core.dmd('message', { text: 'KICKBACK LIT' }, 1, 1500);
  }

  private kickbackFired(x: number): void {
    const core = this.core;
    core.sound('sfx.kickback', x);
    if (!this.state.kickbackLit) return;
    this.state.kickbackLit = false;
    this.state.kickbackSpins = 0;
    core.effect({ type: 'phys', cmd: { type: 'setKickback', id: EL.kickback, armed: false } });
    core.dmd('kickback', {}, 2, 1500);
  }
}

function phaseOf(s: GameState): GamePhase {
  switch (s.flow) {
    case 'ballReady':
    case 'skillWindow':
      return s.playStarted ? 'play' : 'ready';
    default:
      return s.flow;
  }
}
