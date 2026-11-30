import type {
  Action,
  BallId,
  ElementId,
  GameEffect,
  GameView,
  PhysCommand,
  PhysEvent,
  RulesMachine,
  SwitchId,
} from '../../src/core';
import { msToSteps } from '../../src/core';
import { createRules, type RulesOptions, SW } from '../../src/rules';

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
export type PhysInput = DistributiveOmit<PhysEvent, 'step'>;

/** Drives a rules machine step by step, standing in for physics and input. */
export class RulesHarness {
  readonly rules: RulesMachine;
  step = 0;
  private buf: GameEffect[] = [];

  constructor(opts?: RulesOptions) {
    this.rules = createRules(opts);
    this.collect();
  }

  private collect(): void {
    this.buf.push(...this.rules.drainEffects());
  }

  press(action: Action): void {
    this.rules.handle({ type: 'action', action, pressed: true });
    this.collect();
  }

  release(action: Action): void {
    this.rules.handle({ type: 'action', action, pressed: false });
    this.collect();
  }

  tap(action: Action): void {
    this.press(action);
    this.release(action);
  }

  sw(id: SwitchId, ball: BallId = 1): void {
    this.phys({ type: 'switch', id, closed: true, ball });
  }

  swOpen(id: SwitchId, ball: BallId = 1): void {
    this.phys({ type: 'switch', id, closed: false, ball });
  }

  /** Close and open a switch (a ball rolling over it). */
  hit(id: SwitchId, ball: BallId = 1): void {
    this.sw(id, ball);
    this.swOpen(id, ball);
  }

  spin(n = 1): void {
    for (let i = 0; i < n; i++) this.phys({ type: 'spinner', id: 'el.spinner', sw: SW.spinner });
  }

  capture(device: ElementId, ball: BallId = 1): void {
    this.phys({ type: 'captured', device, ball });
  }

  drain(ball: BallId = 1): void {
    this.phys({ type: 'drained', ball });
  }

  phys(e: PhysInput): void {
    this.rules.handle({ ...e, step: this.step } as PhysEvent);
    this.collect();
  }

  /** Tick step by step for `ms` of game time. */
  advance(ms: number): void {
    this.steps(msToSteps(ms));
  }

  steps(n: number): void {
    for (let i = 0; i < n; i++) {
      this.step++;
      this.rules.tick(this.step);
      this.collect();
    }
  }

  /** Effects produced since the last call. */
  effects(): GameEffect[] {
    const out = this.buf;
    this.buf = [];
    return out;
  }

  view(): GameView {
    return this.rules.view();
  }

  // --- scripted helpers ---

  /** Press start; the served ball arrives in the shooter lane. */
  startGame(): void {
    this.tap('start');
    this.advance(10);
    this.sw(SW.shooter);
  }

  /** The ball leaves the shooter lane. */
  plunge(): void {
    this.swOpen(SW.shooter);
  }

  /** Start a game, plunge, let the skill window lapse and touch the playfield once. */
  startPlaying(): void {
    this.startGame();
    this.plunge();
    this.advance(5100);
    this.hit(SW.slingL);
  }

  /** Score change caused by `fn`. */
  delta(fn: () => void): number {
    const before = this.view().score;
    fn();
    return this.view().score - before;
  }
}

export function physCmds(effects: readonly GameEffect[]): PhysCommand[] {
  return effects.flatMap((e) => (e.type === 'phys' ? [e.cmd] : []));
}

export function sounds(effects: readonly GameEffect[]): string[] {
  return effects.flatMap((e) => (e.type === 'sound' ? [e.cue] : []));
}

export function dmds(effects: readonly GameEffect[]): Extract<GameEffect, { type: 'dmd' }>[] {
  return effects.flatMap((e) => (e.type === 'dmd' ? [e] : []));
}

export function lampEffects(effects: readonly GameEffect[]): Extract<GameEffect, { type: 'lamp' }>[] {
  return effects.flatMap((e) => (e.type === 'lamp' ? [e] : []));
}

/** Current skill lane as shown by the last `plunge` scene. */
export function lastPlungeLane(effects: readonly GameEffect[]): number {
  const scenes = dmds(effects).filter((d) => d.scene === 'plunge');
  const lane = scenes[scenes.length - 1]?.args?.lane;
  if (typeof lane !== 'number') throw new Error('no plunge scene');
  return lane;
}
