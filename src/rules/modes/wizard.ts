import type { LampSetting, PhysEvent } from '../../core/events';
import type { LampId } from '../../core/ids';
import { msToSteps } from '../../core/units';
import type { RulesContext } from '../context';
import type { Mode } from '../mode';
import type { GameState } from '../state';
import { EL, LAMP, SW } from '../tableIds';
import { blink, consumeDrop, fireFlashers, OFF, ON, pulse } from './multiball';

export const WIZARD_SHOT = 75_000;
export const SUN_TREASURE = 2_000_000;
export const WIZARD_BALL_SAVE_MS = 20_000;
/** New balls on top of the Map Room ball, which the machine's default saucer hold releases. */
export const WIZARD_SPAWN_MS = [1_500, 3_000, 4_500] as const;
export const WIZARD_KICK_MS = 800;
export const TREASURE_KICK_MS = 2_500;
export const CHASE_MS = 250;

interface Objective {
  readonly name: string;
  readonly lamps: readonly LampId[];
}

/** Indices: 0 left orbit, 1 ramp, 2 Map Room, 3 DIG, 4 right orbit, 5 Vault. */
const OBJECTIVES: readonly Objective[] = [
  { name: 'LEFT ORBIT', lamps: [LAMP.orbitL] },
  { name: 'RAMP', lamps: [LAMP.ramp] },
  { name: 'MAP ROOM', lamps: [LAMP.mapReady] },
  { name: 'DIG', lamps: LAMP.dig },
  { name: 'RIGHT ORBIT', lamps: [LAMP.orbitR] },
  { name: 'VAULT', lamps: [LAMP.vault] },
];
const VAULT = 5;

interface WizardLocal {
  done: boolean[];
  treasureLit: boolean;
  /** All four balls are out; only then can one ball remaining end the mode. */
  released: boolean;
  chaseStart: number;
  /** Mission lamp lit by the chase, updated in onTick (`lamps` gets no step). */
  chase: number;
}

function freshWizard(step: number): WizardLocal {
  return {
    done: OBJECTIVES.map(() => false),
    treasureLit: false,
    released: false,
    chaseStart: step,
    chase: 0,
  };
}

class Wizard implements Mode {
  readonly id = 'wizard' as const;
  /** Mode-local state per machine, keyed by its GameState (see Multiball). */
  private readonly local = new WeakMap<Readonly<GameState>, WizardLocal>();

  private of(s: Readonly<GameState>): WizardLocal {
    let w = this.local.get(s);
    if (!w) {
      w = freshWizard(0);
      this.local.set(s, w);
    }
    return w;
  }

  canStart(s: Readonly<GameState>): boolean {
    return s.wizardReady;
  }

  onEnter(ctx: RulesContext): void {
    const s = ctx.state;
    const w = freshWizard(ctx.step);
    this.local.set(s, w);
    s.wizardReady = false;
    s.modeEndsAtStep = 0;
    ctx.music('wizard');
    ctx.sound('sting.multiball');
    ctx.dmd('multiball', { name: 'HEART OF THE SUN' }, 2, 3000);
    ctx.startBallSave(WIZARD_BALL_SAVE_MS);
    for (const [i, ms] of WIZARD_SPAWN_MS.entries()) {
      const last = i === WIZARD_SPAWN_MS.length - 1;
      ctx.after(
        ms,
        () => {
          ctx.spawnBall();
          if (last) w.released = true;
        },
        { keep: false },
      );
    }
    ctx.resetDrops();
    this.updateShots(ctx);
  }

  onEvent(ctx: RulesContext, e: PhysEvent): boolean {
    if (consumeDrop(ctx, e)) return true;
    if (e.type !== 'switch' || !e.closed) return false;
    switch (e.id) {
      case SW.orbitL:
        if (ctx.isOrbitShot(SW.orbitL)) this.shot(ctx, 0);
        return false;
      case SW.rampMade:
        this.shot(ctx, 1);
        return false;
      case SW.saucerMap:
        this.shot(ctx, 2);
        ctx.kickSaucer(EL.saucerMap, WIZARD_KICK_MS);
        return true;
      case SW.orbitR:
        if (ctx.isOrbitShot(SW.orbitR)) this.shot(ctx, 4);
        return false;
      case SW.saucerVault:
        if (this.of(ctx.state).treasureLit) this.treasure(ctx);
        else {
          this.shot(ctx, VAULT);
          ctx.kickSaucer(EL.saucerVault, WIZARD_KICK_MS);
        }
        return true;
    }
    // Consumed so the standups do not light DIG and re-open the Map Room.
    if (SW.standups.includes(e.id)) {
      this.shot(ctx, 3);
      return true;
    }
    return false;
  }

  onTick(ctx: RulesContext): void {
    const w = this.of(ctx.state);
    w.chase = Math.floor((ctx.step - w.chaseStart) / msToSteps(CHASE_MS)) % LAMP.missions.length;
    if (w.released && ctx.state.ballsInPlay <= 1) ctx.endMode('complete');
  }

  onExit(ctx: RulesContext): void {
    const s = ctx.state;
    s.missionsDone = [false, false, false, false];
    s.wizardReady = false;
    s.mapReady = false;
    s.dig = [false, false, false];
    ctx.resetDrops();
  }

  lamps(s: Readonly<GameState>, out: Map<LampId, LampSetting>): void {
    const w = this.of(s);
    out.set(LAMP.wizard, pulse(2));
    for (const [i, o] of OBJECTIVES.entries()) {
      const setting = w.done[i] ? ON : blink(6);
      for (const id of o.lamps) out.set(id, setting);
    }
    if (w.treasureLit) out.set(LAMP.vault, pulse(3));
    for (const [i, id] of LAMP.missions.entries()) out.set(id, i === w.chase ? ON : OFF);
  }

  /** Every objective shot scores; the first hit of each also marks it. */
  private shot(ctx: RulesContext, i: number): void {
    ctx.score(WIZARD_SHOT);
    const w = this.of(ctx.state);
    const o = OBJECTIVES[i];
    if (!o || w.done[i]) return;
    w.done[i] = true;
    const n = w.done.filter(Boolean).length;
    ctx.dmd('message', { text: o.name, sub: `${n} OF ${OBJECTIVES.length}` }, 2, 1500);
    ctx.sound('sting.jackpot');
    if (n === OBJECTIVES.length) w.treasureLit = true;
    this.updateShots(ctx);
  }

  private treasure(ctx: RulesContext): void {
    ctx.score(SUN_TREASURE);
    ctx.sound('sting.super');
    ctx.dmd('superJackpot', { points: SUN_TREASURE }, 3, 4000);
    fireFlashers(ctx, 1500);
    ctx.kickSaucer(EL.saucerVault, TREASURE_KICK_MS);
    const w = this.of(ctx.state);
    w.treasureLit = false;
    w.done = OBJECTIVES.map(() => false);
    this.updateShots(ctx);
  }

  private updateShots(ctx: RulesContext): void {
    const w = this.of(ctx.state);
    ctx.state.modeShotsLeft = w.treasureLit ? 1 : w.done.filter((d) => !d).length;
  }
}

export function createWizard(): Mode {
  return new Wizard();
}
