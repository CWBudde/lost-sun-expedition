import type { LampSetting, PhysEvent } from '../../core/events';
import type { LampId, ModeId, SwitchId } from '../../core/ids';
import { stepsToMs } from '../../core/units';
import type { RulesContext } from '../context';
import type { Mode, ModeExitReason } from '../mode';
import type { GameState } from '../state';
import { LAMP, SWITCH_X } from '../tableIds';

const TITLE_MS = 2000;
const DONE_MS = 2500;
const FAIL_MS = 2000;
const SHOT_MSG_MS = 1200;
const FLASH_MS = 150;
const INSERT_BLINK: LampSetting = { mode: 'blink', hz: 4 };
const SHOT_STROBE: LampSetting = { mode: 'blink', hz: 8 };
const ON: LampSetting = { mode: 'on' };
/** Completed missions needed before the extra ball lights. */
const EXTRA_BALL_AFTER = 2;

/** Flasher x positions (mm) from the table definition; the nearest one fires on a mission shot. */
const FLASHERS: ReadonlyArray<readonly [LampId, number]> = [
  [LAMP.flashRamp, 150],
  [LAMP.flashVault, 242],
  [LAMP.flashBumpers, 410],
];

export function nearestFlash(id: SwitchId): LampId {
  const x = SWITCH_X[id] ?? 239;
  let best: LampId = LAMP.flashVault;
  let bestDist = Number.POSITIVE_INFINITY;
  for (const [lamp, fx] of FLASHERS) {
    const d = Math.abs(fx - x);
    if (d < bestDist) {
      best = lamp;
      bestDist = d;
    }
  }
  return best;
}

/** True for a closing switch event with this id. */
export function closed(e: PhysEvent, id: SwitchId): boolean {
  return e.type === 'switch' && e.closed && e.id === id;
}

/** Per-run counters the shared mission code keeps; handed to the mission's own callbacks. */
export interface MissionRun {
  /** Counted shots so far this run. */
  readonly count: number;
  /**
   * Count a shot: award `points` (0 = no award or message, e.g. the final saucer shot), flash the
   * flasher nearest `sw` and complete the mission when it was the last shot.
   */
  shot(ctx: RulesContext, label: string, points: number, sw: SwitchId): void;
}

/** What a mission states about itself; everything else lives in `createMission`. */
export interface MissionDef<L> {
  readonly id: ModeId;
  /** 1..4, the mission number and index + 1 into `missionsDone`. */
  readonly n: number;
  readonly name: string;
  readonly timeMs: number;
  readonly shots: number;
  readonly completion: number;
  /** Fresh mode-local state, created on every enter. */
  local(): L;
  enter?(ctx: RulesContext, local: L): void;
  /** Return true to consume the event (see Mode.onEvent). */
  event(ctx: RulesContext, e: PhysEvent, run: MissionRun, local: L): boolean;
  exit?(ctx: RulesContext, reason: ModeExitReason, local: L): void;
  /** Lamps of the shots still needed; they strobe. */
  shotLamps(s: Readonly<GameState>, local: L, run: MissionRun): readonly LampId[];
}

interface RunState<L> {
  local: L;
  count: number;
  awarded: number;
  lastSecs: number;
}

export function createMission<L>(def: MissionDef<L>): Mode {
  const idx = def.n - 1;
  const insert = LAMP.missions[idx] ?? LAMP.missions[0];
  // Keyed by the machine's GameState so one mode object (e.g. the shared MISSIONS list) can serve
  // several rules machines without them sharing mission progress.
  const runs = new WeakMap<Readonly<GameState>, RunState<L>>();
  const stateOf = (s: Readonly<GameState>): RunState<L> => {
    let r = runs.get(s);
    if (!r) {
      r = { local: def.local(), count: 0, awarded: 0, lastSecs: -1 };
      runs.set(s, r);
    }
    return r;
  };

  const secsLeft = (ctx: RulesContext): number =>
    Math.max(0, Math.ceil(stepsToMs(ctx.state.modeEndsAtStep - ctx.step) / 1000));

  const sendStatus = (ctx: RulesContext, r: RunState<L>): void => {
    r.lastSecs = secsLeft(ctx);
    const args = {
      name: def.name,
      secs: r.lastSecs,
      shots: ctx.state.modeShotsLeft,
      total: def.timeMs / 1000,
    };
    ctx.dmd('missionStatus', args, 0, 0);
  };

  const complete = (ctx: RulesContext, r: RunState<L>): void => {
    const s = ctx.state;
    ctx.score(def.completion);
    r.awarded += def.completion;
    s.missionsDone[idx] = true;
    ctx.sound('sting.mission.done');
    ctx.dmd('missionDone', { name: def.name, points: r.awarded }, 2, DONE_MS);
    const done = s.missionsDone.filter(Boolean).length;
    if (done === EXTRA_BALL_AFTER) ctx.lightExtraBall();
    if (done === s.missionsDone.length && s.multiballsPlayed >= 1) s.wizardReady = true;
    ctx.endMode('complete');
  };

  const runOf = (r: RunState<L>): MissionRun => ({
    get count() {
      return r.count;
    },
    shot(ctx, label, points, sw) {
      r.count++;
      ctx.state.modeShotsLeft = Math.max(0, def.shots - r.count);
      ctx.flasher(nearestFlash(sw), FLASH_MS);
      if (points > 0) {
        ctx.score(points);
        r.awarded += points;
        ctx.dmd('message', { text: label, sub: points }, 1, SHOT_MSG_MS);
      }
      if (r.count >= def.shots) complete(ctx, r);
      else sendStatus(ctx, r);
    },
  });

  return {
    id: def.id,
    canStart(s) {
      if (!s.mapReady || s.missionsDone[idx]) return false;
      return s.missionsDone.slice(0, idx).every(Boolean);
    },
    onEnter(ctx) {
      const s = ctx.state;
      const r: RunState<L> = { local: def.local(), count: 0, awarded: 0, lastSecs: -1 };
      runs.set(s, r);
      s.mapReady = false;
      s.dig = [false, false, false];
      ctx.setModeTimer(def.timeMs);
      s.modeShotsLeft = def.shots;
      def.enter?.(ctx, r.local);
      ctx.music('mission');
      ctx.sound('sting.mission.start');
      ctx.dmd('missionStart', { n: def.n, name: def.name }, 2, TITLE_MS);
      sendStatus(ctx, r);
    },
    onEvent(ctx, e) {
      const r = stateOf(ctx.state);
      return def.event(ctx, e, runOf(r), r.local);
    },
    onTick(ctx) {
      const r = stateOf(ctx.state);
      if (secsLeft(ctx) !== r.lastSecs) sendStatus(ctx, r);
    },
    onExit(ctx, reason) {
      if (reason === 'timeout') {
        ctx.sound('sting.mission.fail');
        ctx.dmd('missionFail', { name: def.name }, 2, FAIL_MS);
      }
      def.exit?.(ctx, reason, stateOf(ctx.state).local);
      runs.delete(ctx.state);
      // The status scene was sent with ms 0; put the score back as the base scene.
      ctx.dmd('score', {}, 0, 0);
    },
    lamps(s, out) {
      for (const [i, id] of LAMP.missions.entries()) if (s.missionsDone[i]) out.set(id, ON);
      out.set(insert, INSERT_BLINK);
      const r = stateOf(s);
      for (const id of def.shotLamps(s, r.local, runOf(r))) out.set(id, SHOT_STROBE);
    },
  };
}
