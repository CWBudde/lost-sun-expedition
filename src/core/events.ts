import type {
  Action,
  BallId,
  CueId,
  DmdSceneId,
  ElementId,
  LampId,
  ModeId,
  MusicTrack,
  SpawnId,
  SwitchId,
} from './ids';

/** Commands accepted by the physics world, applied at the start of the next step. */
export type PhysCommand =
  | { type: 'flipper'; id: ElementId; on: boolean }
  /** on=true starts charging the plunger; on=false releases it with the charge reached. */
  | { type: 'plungerCharge'; on: boolean }
  /** Immediate launch (auto-plunge) with power 0..1, for a ball resting in the plunger lane. */
  | { type: 'launch'; power: number }
  /** Table nudge: adds (dx, dy) mm/s to every free ball. */
  | { type: 'nudge'; dx: number; dy: number }
  | { type: 'spawnBall'; at: SpawnId }
  | { type: 'removeBall'; ball: BallId }
  /** Eject the ball held by a saucer. Uses the saucer's own eject speed unless `speed` is given. */
  | { type: 'kick'; device: ElementId; speed?: number }
  /** Raise or lower one drop target (id of the target, not of the bank). */
  | { type: 'setDropTarget'; id: ElementId; up: boolean }
  | { type: 'setGate'; id: ElementId; open: boolean }
  | { type: 'setKickback'; id: ElementId; armed: boolean }
  /** Disable or re-enable all flippers, bumpers and slingshots (tilt). */
  | { type: 'setPower'; on: boolean };

export type HitKind =
  | 'bumper'
  | 'sling'
  | 'standup'
  | 'drop'
  | 'wall'
  | 'rubber'
  | 'metal'
  | 'flipper'
  | 'ball'
  | 'kickback';

/** Events emitted by the physics world. `step` is the physics step in which it happened. */
export type PhysEvent =
  | { type: 'switch'; step: number; id: SwitchId; closed: boolean; ball: BallId }
  /** A collision worth a sound or a light flash. `speed` is the normal impact speed in mm/s. */
  | {
      type: 'hit';
      step: number;
      element: ElementId | null;
      kind: HitKind;
      speed: number;
      x: number;
      y: number;
    }
  /** One half revolution of a spinner. */
  | { type: 'spinner'; step: number; id: ElementId; sw: SwitchId }
  /** A saucer caught a ball and holds it until it gets a `kick` or `removeBall`. */
  | { type: 'captured'; step: number; device: ElementId; ball: BallId }
  /** A ball crossed the drain and was removed from the world. */
  | { type: 'drained'; step: number; ball: BallId }
  | { type: 'layer'; step: number; ball: BallId; from: number; to: number }
  | { type: 'flipperMoved'; step: number; id: ElementId; phase: 'up' | 'down' | 'stop' }
  | { type: 'launched'; step: number; ball: BallId; speed: number };

export interface ActionEvent {
  type: 'action';
  action: Action;
  pressed: boolean;
}

export type LampMode = 'off' | 'on' | 'blink' | 'pulse';

export interface LampSetting {
  mode: LampMode;
  /** Blink or pulse frequency in Hz (default 4). */
  hz?: number;
}

export type DmdArgs = Readonly<Record<string, string | number>>;

/** Side effects requested by the rules. `sim/game` routes them to physics, audio, lamps and display. */
export type GameEffect =
  | { type: 'phys'; cmd: PhysCommand }
  | { type: 'lamp'; id: LampId; mode: LampMode; hz?: number }
  | { type: 'flasher'; id: LampId; ms: number }
  /** `x` is the playfield x in mm, for stereo panning. */
  | { type: 'sound'; cue: CueId; x?: number; gain?: number }
  | { type: 'music'; track: MusicTrack; fadeMs?: number }
  /** Show a scene for `ms` (0 = until replaced). Higher priority interrupts lower. */
  | { type: 'dmd'; scene: DmdSceneId; args?: DmdArgs; priority: number; ms: number }
  | { type: 'shake'; amount: number }
  /** A finished high-score entry, to be persisted by the shell. */
  | { type: 'hiscore'; name: string; score: number };

export type GamePhase = 'attract' | 'ready' | 'play' | 'bonus' | 'hiscore' | 'gameOver';

/** Read-only view of the rules state for renderer, HUD and tests. */
export interface GameView {
  phase: GamePhase;
  tilted: boolean;
  /** Ball number 1..3 (0 in attract). */
  ballNo: number;
  score: number;
  bonusX: number;
  mode: ModeId | null;
  /** Remaining mode time in ms, or 0 when no timed mode runs. */
  modeMs: number;
  /** Shots still needed in the active mode. */
  modeShotsLeft: number;
  ballSaveMs: number;
  ballsLocked: number;
  ballsInPlay: number;
  extraBalls: number;
  lamps: ReadonlyMap<LampId, LampSetting>;
}
