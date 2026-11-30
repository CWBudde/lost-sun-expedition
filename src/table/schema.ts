import type { Action, ElementId, LampId, MaterialId, SpawnId, SwitchId } from '../core/ids';

/**
 * Table definition: the single source of geometry for physics, renderer, debug overlay and art.
 * Authoring units: millimetres and degrees (counter-clockwise from +x), origin bottom-left,
 * +y up-table. Static colliders are zero-thickness curves: the ball collides with them from
 * either side at a distance of one ball radius, and their end points act as point obstacles.
 */

export type Pt = readonly [x: number, y: number];

interface Base {
  id: ElementId;
  /** 0 = playfield (default), 1+ = elevated ramp levels. A ball only touches its own layer. */
  layer?: number;
}

/** Open or closed polyline wall. */
export interface WallDef extends Base {
  kind: 'wall';
  pts: readonly Pt[];
  closed?: boolean;
  material: MaterialId;
  /** Visual height in mm (default 25). */
  height?: number;
}

/** Circular arc wall from angle a0 to a1 (degrees, counter-clockwise, a1 > a0). */
export interface ArcDef extends Base {
  kind: 'arc';
  center: Pt;
  radius: number;
  a0: number;
  a1: number;
  material: MaterialId;
  height?: number;
}

/** Round post or rubber ring. */
export interface PostDef extends Base {
  kind: 'post';
  center: Pt;
  radius: number;
  material: MaterialId;
}

/** Flipper: a capsule from the pivot to the tip centre, tapered from baseRadius to tipRadius. */
export interface FlipperDef extends Base {
  kind: 'flipper';
  pivot: Pt;
  /** Pivot to tip-centre distance. */
  length: number;
  baseRadius: number;
  tipRadius: number;
  /** Direction pivot->tip at rest and fully raised, in degrees. */
  restDeg: number;
  upDeg: number;
  action: Extract<Action, 'flipL' | 'flipR'>;
}

/** Pop bumper: a circle that kicks the ball radially when hit harder than a threshold. */
export interface BumperDef extends Base {
  kind: 'bumper';
  center: Pt;
  /** Collision radius of the skirt/ring. */
  radius: number;
  switch: SwitchId;
  lamp?: LampId;
}

/**
 * Slingshot: triangle a-b-c. The face a->b is the kicking rubber (kicks along its normal away
 * from c); faces b->c and c->a are plain rubber walls.
 */
export interface SlingDef extends Base {
  kind: 'sling';
  a: Pt;
  b: Pt;
  c: Pt;
  switch: SwitchId;
}

/** Standup target: a short rubber-faced wall centred at `center`, facing `normalDeg`. */
export interface StandupDef extends Base {
  kind: 'standup';
  center: Pt;
  width: number;
  normalDeg: number;
  switch: SwitchId;
  lamp?: LampId;
}

export interface DropTargetDef {
  id: ElementId;
  center: Pt;
  switch: SwitchId;
  lamp?: LampId;
}

/** Bank of drop targets. A target is a wall while up; a hit drops it and closes its switch. */
export interface DropBankDef extends Base {
  kind: 'dropBank';
  targets: readonly DropTargetDef[];
  width: number;
  normalDeg: number;
}

/** Rollover/optical sensor: closed while a ball centre is within `radius` of `center`. */
export interface RolloverDef extends Base {
  kind: 'rollover';
  center: Pt;
  radius: number;
  switch: SwitchId;
  lamp?: LampId;
}

/** Spinner: a gate across a lane that the ball passes through and sets spinning. */
export interface SpinnerDef extends Base {
  kind: 'spinner';
  a: Pt;
  b: Pt;
  switch: SwitchId;
}

/**
 * One-way gate: segment a-b that lets the ball pass when it moves toward the left-hand normal of
 * a->b (i.e. (-(by-ay), bx-ax)) and blocks it the other way. `open` gates pass both ways.
 */
export interface GateDef extends Base {
  kind: 'gate';
  a: Pt;
  b: Pt;
  open?: boolean;
}

/** Saucer/kick-out hole: captures a slow enough ball, holds it, ejects it on command. */
export interface SaucerDef extends Base {
  kind: 'saucer';
  center: Pt;
  radius: number;
  /** Capture only below this speed (mm/s). */
  maxCaptureSpeed: number;
  ejectDeg: number;
  ejectSpeed: number;
  switch: SwitchId;
  lamp?: LampId;
}

/** Drain: a ball whose centre crosses segment a-b is removed and reported as drained. */
export interface DrainDef extends Base {
  kind: 'drain';
  a: Pt;
  b: Pt;
}

/** Plunger: launches a ball resting within `radius` of `rest` along `dirDeg`. */
export interface PlungerDef extends Base {
  kind: 'plunger';
  rest: Pt;
  radius: number;
  dirDeg: number;
  switch: SwitchId;
}

/** Kickback: when armed, a ball entering the zone is shot along `dirDeg`. */
export interface KickbackDef extends Base {
  kind: 'kickback';
  center: Pt;
  radius: number;
  dirDeg: number;
  speed: number;
  switch: SwitchId;
  lamp?: LampId;
}

/**
 * Layer portal: a ball on `from` whose centre crosses a->b toward the left-hand normal moves to
 * layer `to`. Used at ramp entrances and exits.
 */
export interface PortalDef extends Base {
  kind: 'portal';
  a: Pt;
  b: Pt;
  from: number;
  to: number;
}

/**
 * Ramp surface on an elevated layer: balls on `layer` near the centreline feel gravity along the
 * slope given by `heights` (mm above the playfield at each centreline point). Side walls are
 * separate wall elements on the same layer.
 */
export interface RampSurfaceDef extends Base {
  kind: 'rampSurface';
  layer: number;
  path: readonly Pt[];
  heights: readonly number[];
  /** Half width of the region that belongs to the ramp. */
  halfWidth: number;
}

/**
 * Wire rail: a ball on `layer` that comes within `captureRadius` of path[0] is carried along the
 * path as a 1D bead under gravity, then released at the last point onto `exitLayer`.
 */
export interface WireRailDef extends Base {
  kind: 'wireRail';
  layer: number;
  path: readonly Pt[];
  heights: readonly number[];
  captureRadius: number;
  exitLayer: number;
  switch?: SwitchId;
}

export type InsertShape = 'circle' | 'arrow' | 'rect' | 'star';

/** Lit playfield insert. Purely visual; drawn by the engine, never painted into the art. */
export interface InsertDef extends Base {
  kind: 'insert';
  center: Pt;
  shape: InsertShape;
  /** Diameter (circle/star) or width x length (arrow/rect). */
  size: readonly [number, number];
  rotDeg?: number;
  /** CSS hex colour of the lit insert. */
  color: string;
  lamp: LampId;
  label?: string;
}

/** Flat plastic above the playfield. Purely visual. */
export interface PlasticDef extends Base {
  kind: 'plastic';
  outline: readonly Pt[];
  /** Height above the playfield in mm. */
  z: number;
  /** Cell index in the plastics art sheet. */
  artCell: number;
}

/** Flasher lamp dome. Purely visual. */
export interface FlasherDef extends Base {
  kind: 'flasher';
  center: Pt;
  lamp: LampId;
  color: string;
}

export type ElementDef =
  | WallDef
  | ArcDef
  | PostDef
  | FlipperDef
  | BumperDef
  | SlingDef
  | StandupDef
  | DropBankDef
  | RolloverDef
  | SpinnerDef
  | GateDef
  | SaucerDef
  | DrainDef
  | PlungerDef
  | KickbackDef
  | PortalDef
  | RampSurfaceDef
  | WireRailDef
  | InsertDef
  | PlasticDef
  | FlasherDef;

export type ElementKind = ElementDef['kind'];

export interface SpawnDef {
  id: SpawnId;
  at: Pt;
  layer?: number;
}

export interface TableDef {
  name: string;
  /** Bumped whenever geometry changes; the art pipeline pins the version it painted for. */
  layoutVersion: number;
  width: number;
  height: number;
  inclineDeg: number;
  elements: readonly ElementDef[];
  spawns: readonly SpawnDef[];
}
