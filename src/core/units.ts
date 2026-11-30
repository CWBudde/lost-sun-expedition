/**
 * Unit conventions, used by every module:
 * - lengths in millimetres, time in seconds, speeds in mm/s, angles in radians
 *   (table definitions use degrees and are converted by the table builder);
 * - playfield frame: origin bottom-left, +x right, +y up-table (away from the player),
 *   +z out of the playfield; angles are measured counter-clockwise from +x;
 * - masses in kg, moments of inertia in kg*mm^2.
 */

/** Physics steps per second. All game timing is counted in steps. */
export const STEP_HZ = 2000;
/** Duration of one physics step in seconds. */
export const DT = 1 / STEP_HZ;

export const DEG = Math.PI / 180;

export function msToSteps(ms: number): number {
  return Math.round((ms * STEP_HZ) / 1000);
}

export function stepsToMs(steps: number): number {
  return (steps * 1000) / STEP_HZ;
}
