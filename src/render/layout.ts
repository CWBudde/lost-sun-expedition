import { Vector3 } from 'three';
import { DEG } from '../core/units';

/**
 * Machine layout shared by the scene builders and the camera. World units are mm. The playfield
 * group is rotated about the x axis through the player end, so table (x, y, h) maps to local
 * (x, h, -y) and then up by the incline; the cabinet and backbox stay level.
 */

export const BALL_R = 13.5;
/** Height of the glass above the playfield, also the top of the side rails. */
export const GLASS_H = 60;
/** Width of the wooden side rails outside the playfield. */
export const RAIL_W = 32;
/** Depth of the backbox front face behind the far end of the playfield. */
const BACKBOX_GAP = 12;

export interface Rect3 {
  /** Centre in world coordinates. */
  cx: number;
  cy: number;
  cz: number;
  w: number;
  h: number;
}

export interface MachineLayout {
  width: number;
  height: number;
  incline: number;
  /** World y of the backbox bottom edge. */
  backboxBottom: number;
  /** World z of the backbox front face. */
  backboxFront: number;
  backboxW: number;
  backboxH: number;
  /** Display rectangle on the backbox front face (128:32, 80% of the backbox width). */
  display: Rect3;
  backglass: Rect3;
}

export function machineLayout(width: number, height: number, inclineDeg: number): MachineLayout {
  const incline = inclineDeg * DEG;
  const backY = height * Math.sin(incline);
  const backZ = -height * Math.cos(incline);
  const backboxW = width;
  const backboxH = 0.45 * width;
  const backboxBottom = backY + GLASS_H;
  const backboxFront = backZ - BACKBOX_GAP;
  const dispW = 0.8 * backboxW;
  const dispH = dispW / 4;
  const margin = 0.04 * width;
  const dispCy = backboxBottom + margin + dispH / 2;
  const glassBottom = dispCy + dispH / 2 + 0.03 * width;
  const glassTop = backboxBottom + backboxH - 0.03 * width;
  return {
    width,
    height,
    incline,
    backboxBottom,
    backboxFront,
    backboxW,
    backboxH,
    display: { cx: width / 2, cy: dispCy, cz: backboxFront + 0.5, w: dispW, h: dispH },
    backglass: {
      cx: width / 2,
      cy: (glassBottom + glassTop) / 2,
      cz: backboxFront + 0.5,
      w: 0.9 * backboxW,
      h: glassTop - glassBottom,
    },
  };
}

/** Table point (x, y) at height h above the playfield to world coordinates. */
export function tableToWorld(l: MachineLayout, x: number, y: number, h: number, out: Vector3): Vector3 {
  const c = Math.cos(l.incline);
  const s = Math.sin(l.incline);
  return out.set(x, h * c + y * s, h * s - y * c);
}

/** Points that must be in view: the four playfield corners, then the four display corners. */
export function framingPoints(l: MachineLayout): Vector3[] {
  const pts = [
    tableToWorld(l, 0, 0, 0, new Vector3()),
    tableToWorld(l, l.width, 0, 0, new Vector3()),
    tableToWorld(l, 0, l.height, 0, new Vector3()),
    tableToWorld(l, l.width, l.height, 0, new Vector3()),
  ];
  const d = l.display;
  for (const sx of [-0.5, 0.5])
    for (const sy of [-0.5, 0.5]) pts.push(new Vector3(d.cx + sx * d.w, d.cy + sy * d.h, d.cz));
  return pts;
}
