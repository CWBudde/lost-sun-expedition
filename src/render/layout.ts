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
/** Width over height of the backglass art (`tex/backglass.webp`, 1536x1024). */
export const BACKGLASS_ASPECT = 1.5;
/** Width over height of the title lettering (`tex/logo.webp`, 1024x427). */
export const LOGO_ASPECT = 1024 / 427;
/** Fraction of the backglass height, from the top, that the art keeps as plain sky for the title. */
export const SKY_BAND = 0.22;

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
  /** Backglass picture, BACKGLASS_ASPECT wide, above the display. */
  backglass: Rect3;
  /** Title lettering, a little in front of the backglass inside its sky band. */
  logo: Rect3;
}

export function machineLayout(width: number, height: number, inclineDeg: number): MachineLayout {
  const incline = inclineDeg * DEG;
  const backY = height * Math.sin(incline);
  const backZ = -height * Math.cos(incline);
  const backboxW = width;
  const backboxBottom = backY + GLASS_H;
  const backboxFront = backZ - BACKBOX_GAP;
  const dispW = 0.8 * backboxW;
  const dispH = dispW / 4;
  const margin = 0.04 * width;
  const dispCy = backboxBottom + margin + dispH / 2;
  // The backbox grows to fit the art at its own aspect instead of squashing it into a fixed height.
  const glassW = 0.9 * backboxW;
  const glassH = glassW / BACKGLASS_ASPECT;
  const glassBottom = dispCy + dispH / 2 + 0.03 * width;
  const glassTop = glassBottom + glassH;
  const backboxH = glassTop + 0.03 * width - backboxBottom;
  // The art's biplane reaches up to about 19.5 % below the top edge near the centre, so the title
  // stays above that line; at the full 55-60 % width it would be taller than the whole sky band.
  const logoH = 0.18 * glassH;
  const logoW = logoH * LOGO_ASPECT;
  const logoCy = glassTop - 0.015 * glassH - logoH / 2;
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
      w: glassW,
      h: glassH,
    },
    logo: { cx: width / 2, cy: logoCy, cz: backboxFront + 1, w: logoW, h: logoH },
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
