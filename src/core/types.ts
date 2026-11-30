import type { ActionEvent, GameEffect, GameView, PhysCommand, PhysEvent } from './events';
import type { BallId, CueId, ElementId, MaterialId, MusicTrack } from './ids';

export interface Vec2 {
  x: number;
  y: number;
}

export interface SurfaceParams {
  /** Restitution at zero impact speed. */
  restitution: number;
  /** Coulomb friction coefficient for the tangential impulse. */
  friction: number;
}

/** All tunable physics numbers. Lengths mm, speeds mm/s, accelerations mm/s^2. */
export interface PhysicsParams {
  ballRadius: number;
  ballMass: number;
  /** In-plane gravity toward -y (g * sin(incline)). */
  gravity: number;
  /** Full gravity along a slope of 1 mm rise per mm run, used by ramps and wire rails. */
  gravityFull: number;
  maxSpeed: number;
  /** Linear velocity damping per second. */
  linearDamping: number;
  /** Constant rolling deceleration. */
  rollingResistance: number;
  /** e = restitution / (1 + restitutionFalloff * vn), vn in m/s. */
  restitutionFalloff: number;
  surfaces: Record<MaterialId, SurfaceParams>;
  ballBallRestitution: number;
  /** Flipper angular acceleration while the coil is on / while returning, rad/s^2. */
  flipperAccelUp: number;
  flipperAccelDown: number;
  /** Maximum flipper angular speed, rad/s. */
  flipperMaxOmega: number;
  /** Flipper moment of inertia about its pivot, kg*mm^2. */
  flipperInertia: number;
  /** Fraction of angular speed kept (reversed) when the flipper hits an end stop. */
  flipperStopRestitution: number;
  slingKick: number;
  slingThreshold: number;
  bumperKick: number;
  plungerMinSpeed: number;
  plungerMaxSpeed: number;
  /** Seconds to reach full plunger charge. */
  plungerChargeTime: number;
}

export interface BallState {
  id: BallId;
  x: number;
  y: number;
  /** Height above the playfield surface of the ball's lowest point (0 on the playfield). */
  z: number;
  vx: number;
  vy: number;
  /** Spin about +z in rad/s. */
  spin: number;
  layer: number;
  /** Element holding the ball (saucer or wire rail), or null when free. */
  heldBy: ElementId | null;
}

export interface FlipperState {
  id: ElementId;
  angle: number;
  omega: number;
}

/** Everything a renderer, overlay or audio engine needs to show one instant of the world. */
export interface WorldSnapshot {
  step: number;
  balls: BallState[];
  flippers: FlipperState[];
  /** Drop target id -> true when up. */
  drops: Record<string, boolean>;
  /** Spinner id -> angle in rad. */
  spinners: Record<string, number>;
  /** Plunger charge 0..1. */
  plunger: number;
}

export interface PhysicsWorld {
  /** Advance exactly one step of DT seconds after applying `cmds`. */
  step(cmds: readonly PhysCommand[]): void;
  /** Return and clear the events produced since the last call. */
  drainEvents(): PhysEvent[];
  snapshot(): WorldSnapshot;
  /** Order-stable hash of the full dynamic state, for determinism tests. */
  hash(): number;
  readonly params: PhysicsParams;
}

export interface RulesMachine {
  handle(e: PhysEvent | ActionEvent): void;
  /** Called once per physics step, after the step's events were handled. */
  tick(step: number): void;
  /** Return and clear the effects produced since the last call. */
  drainEffects(): GameEffect[];
  view(): GameView;
}

export interface InputSource {
  /** Return and clear the action changes since the last call. */
  poll(): ActionEvent[];
  dispose(): void;
}

export interface PlayOptions {
  /** Playfield x in mm, mapped to stereo pan. */
  x?: number;
  gain?: number;
  /** Playback rate multiplier (default 1). */
  rate?: number;
}

export interface AudioEngine {
  /** Create/resume the audio context; call from a user gesture. */
  unlock(): Promise<void>;
  play(cue: CueId, opts?: PlayOptions): void;
  /** Update the rolling-noise voice of one ball; speed 0 silences it. */
  setRoll(ball: BallId, speed: number, x: number): void;
  music(track: MusicTrack, fadeMs?: number): void;
  setVolume(bus: 'master' | 'sfx' | 'music', value: number): void;
}

export const DMD_W = 128;
export const DMD_H = 32;

/** Dot-matrix frame: DMD_W * DMD_H bytes, row-major from the top-left, each 0..3 (off..full). */
export type DmdBuffer = Uint8Array;
