import type { ActionEvent, GameEffect, GameView, PhysCommand, PhysEvent } from '../core/events';
import type { RulesMachine, WorldSnapshot } from '../core/types';
import { STEP_HZ } from '../core/units';
import { createWorld, type World, type WorldOptions } from '../physics/world';
import type { TableDef } from '../table/schema';

/** Everything the shell (renderer, audio, display) needs from the steps since the last drain. */
export interface GameOutput {
  phys: PhysEvent[];
  /** All effects except `phys` commands, which the simulation applies itself. */
  effects: GameEffect[];
}

/** Headless game: physics world + rules, advanced one fixed step at a time. */
export interface Game {
  readonly world: World;
  readonly rules: RulesMachine;
  /** Advance one physics step. `actions` are the input changes that arrived since the last step. */
  step(actions?: readonly ActionEvent[]): void;
  /** Inject physics commands from outside the rules (debug tools). */
  command(cmd: PhysCommand): void;
  drain(): GameOutput;
  view(): GameView;
  snapshot(): WorldSnapshot;
  readonly stepCount: number;
}

// Ball search: if no free ball has moved this far for this long, shake the table a little.
const SEARCH_CHECK_STEPS = STEP_HZ / 4;
const SEARCH_AFTER_STEPS = STEP_HZ * 6;
const SEARCH_MOVE_MM = 2;

export function createGame(def: TableDef, rules: RulesMachine, opts: WorldOptions = {}): Game {
  const world = createWorld(def, opts);
  let out: GameOutput = { phys: [], effects: [] };
  let pending: PhysCommand[] = [];
  let steps = 0;
  const lastPos = new Map<number, { x: number; y: number }>();
  let lastMoveStep = 0;
  let searchKick = 1;

  function routeEffects(): void {
    for (const fx of rules.drainEffects()) {
      if (fx.type === 'phys') pending.push(fx.cmd);
      else out.effects.push(fx);
    }
  }

  function ballSearch(): void {
    let moved = false;
    let free = 0;
    for (const b of world.snapshot().balls) {
      if (b.heldBy) continue;
      free++;
      const p = lastPos.get(b.id);
      if (!p || Math.hypot(b.x - p.x, b.y - p.y) > SEARCH_MOVE_MM) {
        lastPos.set(b.id, { x: b.x, y: b.y });
        moved = true;
      }
    }
    if (moved || free === 0) {
      lastMoveStep = steps;
      return;
    }
    if (steps - lastMoveStep < SEARCH_AFTER_STEPS) return;
    // Alternate the direction so a ball cannot be nudged back and forth into the same pocket.
    searchKick = -searchKick;
    pending.push({ type: 'nudge', dx: 260 * searchKick, dy: 320 });
    lastMoveStep = steps - SEARCH_AFTER_STEPS + STEP_HZ;
  }

  return {
    world,
    rules,
    get stepCount() {
      return steps;
    },
    step(actions = []) {
      for (const a of actions) rules.handle(a);
      routeEffects();
      const cmds = pending;
      pending = [];
      world.step(cmds);
      for (const e of world.drainEvents()) {
        out.phys.push(e);
        rules.handle(e);
      }
      rules.tick(steps);
      routeEffects();
      steps++;
      if (steps % SEARCH_CHECK_STEPS === 0) ballSearch();
    },
    command(cmd) {
      pending.push(cmd);
    },
    drain() {
      const o = out;
      out = { phys: [], effects: [] };
      return o;
    },
    view: () => rules.view(),
    snapshot: () => world.snapshot(),
  };
}
