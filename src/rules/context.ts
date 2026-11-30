import type { DmdArgs, GameEffect } from '../core/events';
import type { BallId, CueId, DmdSceneId, ElementId, LampId, ModeId, MusicTrack, SwitchId } from '../core/ids';
import type { Rng } from '../core/rng';
import { msToSteps } from '../core/units';
import type { ModeExitReason } from './mode';
import type { Flow, GameState } from './state';
import { EL, SAUCER_X, SPAWN_PLUNGER, SW } from './tableIds';

/** Drains up to this long after the ball save ran out are still saved. */
export const BALL_SAVE_GRACE_MS = 2000;
/** Delay between a ball reaching the shooter lane and an auto-plunge. */
export const AUTO_PLUNGE_MS = 400;
export const AUTO_PLUNGE_POWER = 0.9;
/** An orbit switch does not count if the other orbit switch closed this recently (full loop). */
export const ORBIT_DEDUP_MS = 3000;

export type TimerId = number;

export interface TimerOptions {
  /**
   * Keep the timer when the ball ends, the game tilts or the owning mode exits. Without it, a timer
   * is cancelled on ball end and tilt, and a timer created inside a mode callback also when that
   * mode exits.
   */
  keep?: boolean;
}

/** Helper API handed to base scoring and to modes. All times are in ms of game (step) time. */
export interface RulesContext {
  /** All mutable rules state; modes may read and write it directly. */
  readonly state: GameState;
  /** Current physics step. */
  readonly step: number;
  /** Adds points; ignored while tilted or outside a ball in play. */
  score(points: number): void;
  effect(e: GameEffect): void;
  /** `x` is the playfield x in mm for panning (see SWITCH_X). */
  sound(cue: CueId, x?: number): void;
  /** Priorities: 0 status, 1 info, 2 awards, 3 critical (docs/dmd-scenes.md). ms 0 = until replaced. */
  dmd(scene: DmdSceneId, args: DmdArgs, priority: number, ms: number): void;
  flasher(id: LampId, ms: number): void;
  music(track: MusicTrack, fadeMs?: number): void;
  /** One-shot timer in step time, run during `tick`. See TimerOptions for cancellation. */
  after(ms: number, fn: () => void, opts?: TimerOptions): TimerId;
  cancel(id: TimerId): void;
  /** Spawn a ball at the plunger and auto-plunge it 400 ms after it reaches sw.shooter. */
  spawnBall(): void;
  /** Remove a ball from the world (e.g. a lock); keeps the ball count right. */
  removeBall(ball: BallId): void;
  /** Eject the ball in this saucer after `delayMs`; replaces any kick already scheduled for it. */
  kickSaucer(id: ElementId, delayMs: number): void;
  /** True while the saucer (or, without an id, any saucer) holds a ball. */
  isSaucerHolding(id?: ElementId): boolean;
  /** Ball currently held by a saucer, if any. */
  heldBall(id: ElementId): BallId | undefined;
  /** Raise all Sun Gate drop targets and clear `dropsDown`. */
  resetDrops(): void;
  /** Ball save for `ms` from now (never shortens a running one); the 2 s grace applies on top. */
  startBallSave(ms: number): void;
  /** Time the active mode out `ms` from now (sets `state.modeEndsAtStep`). */
  setModeTimer(ms: number): void;
  /** Start a registered mode now (no `canStart` check); false if a mode is already active. */
  startMode(id: ModeId): boolean;
  /** End the active mode; calls its `onExit` with `reason`. */
  endMode(reason: ModeExitReason): void;
  hasMode(id: ModeId): boolean;
  isSwitchClosed(id: SwitchId): boolean;
  /**
   * Whether this orbit switch closing counts as an orbit shot (the other orbit switch did not close
   * in the previous 3 s). Valid inside `onEvent` for the closing event.
   */
  isOrbitShot(id: SwitchId): boolean;
  /** Light `lamp.map.extraball` unless it was already lit once this game. */
  lightExtraBall(): boolean;
  /** Award a shoot-again ball now (knocker, stinger, display). */
  awardExtraBall(): void;
  /** Raise bonus X by n, capped at 6. */
  addBonusX(n: number): void;
  /** Deterministic randomness seeded from the rules options. */
  readonly rng: Rng;
}

interface Timer {
  id: TimerId;
  at: number;
  fn: () => void;
  keep: boolean;
  owner: ModeId | null;
}

interface Kick {
  device: ElementId;
  at: number;
}

/** Mode lifecycle callbacks the machine installs into the core. */
export interface CoreHooks {
  startMode(id: ModeId): boolean;
  endMode(reason: ModeExitReason): void;
  hasMode(id: ModeId): boolean;
}

const BALL_FLOWS: ReadonlySet<string> = new Set(['ballReady', 'skillWindow', 'play']);

/** The concrete RulesContext plus the bookkeeping the machine needs (timers, kicks, switches). */
export class RulesCore implements RulesContext {
  step = 0;
  /** Mode whose callback is currently running; timers created now belong to it. */
  owner: ModeId | null = null;
  autoLaunchPending = 0;
  /** A plunger charge was started and its release must be forwarded. */
  plungerCharging = false;
  readonly held = new Map<ElementId, BallId>();
  private effects: GameEffect[] = [];
  private timers: Timer[] = [];
  private nextTimerId = 1;
  private kicks: Kick[] = [];
  private readonly closed = new Set<SwitchId>();

  constructor(
    readonly state: GameState,
    readonly rng: Rng,
    private readonly hooks: CoreHooks,
  ) {}

  /** A ball is being played (ready, skill window or play). */
  inBall(): boolean {
    return BALL_FLOWS.has(this.state.flow);
  }

  setFlow(flow: Flow): void {
    this.state.flow = flow;
    this.state.flowStep = this.step;
  }

  score(points: number): void {
    if (this.state.tilted || !this.inBall()) return;
    this.state.score += points;
  }

  effect(e: GameEffect): void {
    this.effects.push(e);
  }

  sound(cue: CueId, x?: number): void {
    this.effects.push(x === undefined ? { type: 'sound', cue } : { type: 'sound', cue, x });
  }

  dmd(scene: DmdSceneId, args: DmdArgs, priority: number, ms: number): void {
    this.effects.push({ type: 'dmd', scene, args, priority, ms });
  }

  flasher(id: LampId, ms: number): void {
    this.effects.push({ type: 'flasher', id, ms });
  }

  music(track: MusicTrack, fadeMs?: number): void {
    this.effects.push(fadeMs === undefined ? { type: 'music', track } : { type: 'music', track, fadeMs });
  }

  drainEffects(): GameEffect[] {
    const out = this.effects;
    this.effects = [];
    return out;
  }

  // --- timers ---

  after(ms: number, fn: () => void, opts?: TimerOptions): TimerId {
    const id = this.nextTimerId++;
    const keep = opts?.keep ?? false;
    this.timers.push({ id, at: this.step + msToSteps(ms), fn, keep, owner: keep ? null : this.owner });
    return id;
  }

  /** Timer owned by the machine itself: never cancelled by ball end, tilt or mode exit. */
  systemAfter(ms: number, fn: () => void): TimerId {
    const saved = this.owner;
    this.owner = null;
    const id = this.after(ms, fn, { keep: true });
    this.owner = saved;
    return id;
  }

  cancel(id: TimerId): void {
    this.timers = this.timers.filter((t) => t.id !== id);
  }

  /** 'ball': all non-keep timers; a mode id: that mode's non-keep timers; 'all': everything. */
  cancelTimers(scope: 'ball' | 'all' | ModeId): void {
    if (scope === 'all') {
      this.timers = [];
      this.kicks = [];
    } else if (scope === 'ball') this.timers = this.timers.filter((t) => t.keep);
    else this.timers = this.timers.filter((t) => t.keep || t.owner !== scope);
  }

  /** Run every due timer in (due step, creation) order, including ones created while running. */
  runTimers(): void {
    for (;;) {
      let best: Timer | undefined;
      for (const t of this.timers) {
        if (t.at > this.step) continue;
        if (!best || t.at < best.at || (t.at === best.at && t.id < best.id)) best = t;
      }
      if (!best) return;
      const due = best;
      this.timers = this.timers.filter((t) => t !== due);
      const saved = this.owner;
      this.owner = due.owner;
      due.fn();
      this.owner = saved;
    }
  }

  // --- saucers ---

  kickSaucer(id: ElementId, delayMs: number): void {
    this.kicks = this.kicks.filter((k) => k.device !== id);
    this.kicks.push({ device: id, at: this.step + msToSteps(delayMs) });
  }

  hasPendingKick(id: ElementId): boolean {
    return this.kicks.some((k) => k.device === id);
  }

  runKicks(): void {
    const due = this.kicks.filter((k) => k.at <= this.step);
    if (due.length === 0) return;
    this.kicks = this.kicks.filter((k) => k.at > this.step);
    for (const k of due) {
      this.effects.push({ type: 'phys', cmd: { type: 'kick', device: k.device } });
      this.sound('sfx.saucer.kick', SAUCER_X[k.device]);
      this.held.delete(k.device);
    }
  }

  isSaucerHolding(id?: ElementId): boolean {
    return id === undefined ? this.held.size > 0 : this.held.has(id);
  }

  heldBall(id: ElementId): BallId | undefined {
    return this.held.get(id);
  }

  // --- balls ---

  spawnBall(): void {
    this.serve(true);
  }

  /** Spawn at the plunger; `auto` queues an auto-plunge for when the ball reaches sw.shooter. */
  serve(auto: boolean): void {
    this.effects.push({ type: 'phys', cmd: { type: 'spawnBall', at: SPAWN_PLUNGER } });
    this.sound('sfx.trough', 490);
    this.state.ballsInPlay++;
    if (auto) this.autoLaunchPending++;
  }

  /** Called when sw.shooter closes: fire a queued auto-plunge after 400 ms. */
  onShooterClosed(): void {
    if (this.autoLaunchPending <= 0) return;
    this.autoLaunchPending--;
    this.systemAfter(AUTO_PLUNGE_MS, () => {
      this.effects.push({ type: 'phys', cmd: { type: 'launch', power: AUTO_PLUNGE_POWER } });
    });
  }

  removeBall(ball: BallId): void {
    this.effects.push({ type: 'phys', cmd: { type: 'removeBall', ball } });
    this.forgetBall(ball);
  }

  /** Accounting for a ball that left the world (drain or removal). */
  forgetBall(ball: BallId): void {
    this.state.ballsInPlay = Math.max(0, this.state.ballsInPlay - 1);
    for (const [device, b] of this.held) if (b === ball) this.held.delete(device);
  }

  resetDrops(): void {
    for (const id of EL.drops)
      this.effects.push({ type: 'phys', cmd: { type: 'setDropTarget', id, up: true } });
    this.state.dropsDown = [false, false, false];
    this.sound('sfx.drop.reset', 239);
  }

  startBallSave(ms: number): void {
    this.state.ballSaveEndStep = Math.max(this.state.ballSaveEndStep, this.step + msToSteps(ms));
  }

  /** A drain now would be saved (save time plus grace). */
  ballSaveApplies(): boolean {
    return this.step <= this.state.ballSaveEndStep + msToSteps(BALL_SAVE_GRACE_MS);
  }

  setModeTimer(ms: number): void {
    this.state.modeEndsAtStep = this.step + msToSteps(ms);
  }

  // --- modes ---

  startMode(id: ModeId): boolean {
    return this.hooks.startMode(id);
  }

  endMode(reason: ModeExitReason): void {
    this.hooks.endMode(reason);
  }

  hasMode(id: ModeId): boolean {
    return this.hooks.hasMode(id);
  }

  // --- switches ---

  setSwitch(id: SwitchId, closed: boolean): void {
    if (closed) this.closed.add(id);
    else this.closed.delete(id);
  }

  isSwitchClosed(id: SwitchId): boolean {
    return this.closed.has(id);
  }

  isOrbitShot(id: SwitchId): boolean {
    const other = id === SW.orbitL ? 1 : id === SW.orbitR ? 0 : -1;
    if (other < 0) return false;
    return this.step - this.state.orbitCloseStep[other === 1 ? 1 : 0] >= msToSteps(ORBIT_DEDUP_MS);
  }

  // --- awards ---

  lightExtraBall(): boolean {
    if (this.state.extraBallLitThisGame) return false;
    this.state.extraBallLitThisGame = true;
    this.state.extraBallLit = true;
    return true;
  }

  awardExtraBall(): void {
    this.state.extraBalls++;
    this.state.extraBallLit = false;
    this.sound('sfx.knocker');
    this.sound('sting.extraball');
    this.dmd('extraBall', {}, 2, 2000);
  }

  addBonusX(n: number): void {
    this.state.bonusX = Math.min(6, this.state.bonusX + n);
  }
}
