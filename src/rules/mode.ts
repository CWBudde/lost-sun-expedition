import type { LampSetting, PhysEvent } from '../core/events';
import type { LampId, ModeId } from '../core/ids';
import type { RulesContext, RulesCore } from './context';
import type { GameState } from './state';

export type ModeExitReason = 'complete' | 'timeout' | 'drain' | 'tilt';

/**
 * A rules mode (mission, multiball, wizard). At most one mode is active at a time.
 *
 * Lifecycle:
 * - Start: when `sw.saucer.map` closes, no mode is active and the game is not tilted, the machine
 *   asks every registered mode in `opts.modes` order and starts the first whose `canStart` is true
 *   (so register the wizard before the missions). The Map Room saucer has already scored its base
 *   10,000 and awarded a lit extra ball; it holds the ball for `saucerHoldMs` and then kicks it. A
 *   mode that starts by other means (e.g. multiball on the third lock) calls `ctx.startMode(id)`.
 *   Modes clear the flags that started them themselves (missions: `state.mapReady = false`).
 * - While active: `state.activeMode` is the id. Every PhysEvent goes to `onEvent` first. Returning
 *   true skips base scoring and base saucer handling for that event. Machine bookkeeping always
 *   runs: switch state, ball accounting (`drained` is counted before `onEvent` sees it, and its
 *   return value is ignored), held-saucer tracking, orbit timestamps, playfield-start/ball-save start,
 *   skill shot and kickback spin counting. `onTick` runs once per step after timers.
 * - Timer: set `state.modeEndsAtStep` (or `ctx.setModeTimer(ms)`); 0 = untimed. While any saucer
 *   holds a ball, the machine shifts `modeEndsAtStep` so the timer pauses. Reaching it exits with
 *   'timeout'.
 * - Exit: `onExit` runs on `ctx.endMode(reason)`, timeout, ball end ('drain', after the last ball
 *   drained) and tilt. Afterwards the machine clears `activeMode`, `modeEndsAtStep` and
 *   `modeShotsLeft`, cancels the non-`keep` timers the mode created, kicks any saucer still holding
 *   a ball without a scheduled kick, and restores the `normal` music if a ball is still in play.
 */
export interface Mode {
  readonly id: ModeId;
  /** Hold time of the Map Room ball when this mode starts there (default 2000 ms, title card). */
  readonly saucerHoldMs?: number;
  /** May this mode start now? Asked when `sw.saucer.map` closes while no mode is active. */
  canStart(s: Readonly<GameState>): boolean;
  onEnter(ctx: RulesContext): void;
  /** Return true to consume the event so base scoring and base saucer handling skip it. */
  onEvent(ctx: RulesContext, e: PhysEvent): boolean;
  onTick(ctx: RulesContext): void;
  onExit(ctx: RulesContext, reason: ModeExitReason): void;
  /** Lamp overrides while active (applied on top of the base lamp state). */
  lamps?(s: Readonly<GameState>, out: Map<LampId, LampSetting>): void;
  /**
   * Optional: sees PhysEvents while NO mode is active (and not tilted), before base handling.
   * Return true to consume. Multiball uses it to lock balls in the Vault while `lockLit`.
   * Modes are asked in registration order; the first to consume wins.
   */
  onIdleEvent?(ctx: RulesContext, e: PhysEvent): boolean;
}

export const DEFAULT_SAUCER_HOLD_MS = 2000;

/** Registered modes and the active-mode lifecycle. */
export class ModeRegistry {
  private readonly modes: readonly Mode[];
  private exiting = false;

  constructor(modes: readonly Mode[] = []) {
    const seen = new Set<ModeId>();
    for (const m of modes) {
      if (seen.has(m.id)) throw new Error(`mode ${m.id} registered twice`);
      seen.add(m.id);
    }
    this.modes = modes;
  }

  has(id: ModeId): boolean {
    return this.modes.some((m) => m.id === id);
  }

  get(id: ModeId): Mode | undefined {
    return this.modes.find((m) => m.id === id);
  }

  active(s: Readonly<GameState>): Mode | undefined {
    return s.activeMode === null ? undefined : this.get(s.activeMode);
  }

  firstStartable(s: Readonly<GameState>): Mode | undefined {
    if (s.activeMode !== null) return undefined;
    return this.modes.find((m) => m.canStart(s));
  }

  start(core: RulesCore, mode: Mode): void {
    const s = core.state;
    s.activeMode = mode.id;
    s.modeEndsAtStep = 0;
    s.modeShotsLeft = 0;
    this.asOwner(core, mode.id, () => mode.onEnter(core));
  }

  /** Calls onExit and clears the mode state; returns the mode that exited. */
  exit(core: RulesCore, reason: ModeExitReason): Mode | undefined {
    const mode = this.active(core.state);
    if (!mode || this.exiting) return undefined;
    this.exiting = true;
    try {
      this.asOwner(core, mode.id, () => mode.onExit(core, reason));
    } finally {
      this.exiting = false;
    }
    const s = core.state;
    s.activeMode = null;
    s.modeEndsAtStep = 0;
    s.modeShotsLeft = 0;
    core.cancelTimers(mode.id);
    return mode;
  }

  /** Active mode first; otherwise the idle hooks. Returns true if consumed. */
  routeEvent(core: RulesCore, e: PhysEvent): boolean {
    const mode = this.active(core.state);
    if (mode) return this.asOwner(core, mode.id, () => mode.onEvent(core, e));
    if (core.state.tilted) return false;
    for (const m of this.modes) {
      if (m.onIdleEvent?.(core, e)) return true;
    }
    return false;
  }

  tick(core: RulesCore): void {
    const mode = this.active(core.state);
    if (mode) this.asOwner(core, mode.id, () => mode.onTick(core));
  }

  lamps(s: Readonly<GameState>, out: Map<LampId, LampSetting>): void {
    this.active(s)?.lamps?.(s, out);
  }

  private asOwner<T>(core: RulesCore, id: ModeId, fn: () => T): T {
    const saved = core.owner;
    core.owner = id;
    try {
      return fn();
    } finally {
      core.owner = saved;
    }
  }
}
