import type { GameView } from '../../src/core/events';
import { DMD_H, DMD_W, type DmdBuffer } from '../../src/core/types';

export function newBuf(): DmdBuffer {
  return new Uint8Array(DMD_W * DMD_H);
}

/** One line per row; `.` off, `-` dim, `+` medium, `#` full. */
export function dump(buf: DmdBuffer): string {
  const lines: string[] = [];
  for (let y = 0; y < DMD_H; y++) {
    let l = '';
    for (let x = 0; x < DMD_W; x++) l += '.-+#'.charAt(buf[y * DMD_W + x] ?? 0);
    lines.push(l);
  }
  return lines.join('\n');
}

export function litCount(buf: DmdBuffer): number {
  let n = 0;
  for (const v of buf) if (v > 0) n++;
  return n;
}

export function allInRange(buf: DmdBuffer): boolean {
  for (const v of buf) if (v > 3) return false;
  return true;
}

export function at(buf: DmdBuffer, x: number, y: number): number {
  return buf[y * DMD_W + x] ?? -1;
}

export function makeView(over: Partial<GameView> = {}): GameView {
  return {
    phase: 'play',
    tilted: false,
    ballNo: 2,
    score: 1234567,
    bonusX: 1,
    mode: null,
    modeMs: 0,
    modeShotsLeft: 0,
    ballSaveMs: 0,
    ballsLocked: 0,
    ballsInPlay: 1,
    extraBalls: 0,
    lamps: new Map(),
    ...over,
  };
}
