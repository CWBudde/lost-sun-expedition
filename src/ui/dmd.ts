import type { DmdArgs, GameEffect, GameView } from '../core/events';
import type { DmdSceneId } from '../core/ids';
import { DMD_H, DMD_W, type DmdBuffer } from '../core/types';
import { SCENES } from './dmdScenes';

export type DmdRequest = Extract<GameEffect, { type: 'dmd' }>;

const NO_ARGS: DmdArgs = Object.freeze({});

interface Slot {
  scene: DmdSceneId;
  args: DmdArgs;
  priority: number;
  /** 0 = base scene, shown until replaced. */
  ms: number;
}

const DEFAULT_BASE: Slot = { scene: 'score', args: NO_ARGS, priority: 0, ms: 0 };

/**
 * Decides which scene the display shows (rules in docs/dmd-scenes.md) and rasterises it.
 *
 * - A request with priority >= the current scene's replaces it.
 * - `ms: 0` requests are base scenes; the latest one is remembered, and a timed scene falls back to
 *   it (or to `score`) when it expires.
 * - A lower-priority timed request is dropped. A lower-priority base request does not interrupt,
 *   but becomes the remembered base: when the current scene is itself a base scene it is replaced
 *   right away, since a base scene stands for the game state and the newest state wins.
 */
export class DmdDirector {
  private readonly buf: DmdBuffer = new Uint8Array(DMD_W * DMD_H);
  private cur: Slot = DEFAULT_BASE;
  private startMs = 0;
  private base: Slot | null = null;

  handle(e: DmdRequest, nowMs: number): void {
    this.expire(nowMs);
    const slot: Slot = {
      scene: e.scene,
      args: e.args ?? NO_ARGS,
      priority: e.priority,
      ms: Math.max(0, e.ms),
    };
    const isBase = slot.ms === 0;
    if (isBase) this.base = slot;
    if (slot.priority >= this.cur.priority || (isBase && this.cur.ms === 0)) {
      this.cur = slot;
      this.startMs = nowMs;
    }
  }

  render(view: GameView, nowMs: number): DmdBuffer {
    this.expire(nowMs);
    this.buf.fill(0);
    SCENES[this.cur.scene](this.buf, this.cur.args, view, Math.max(0, nowMs - this.startMs));
    return this.buf;
  }

  current(): { scene: DmdSceneId; args: DmdArgs } {
    return { scene: this.cur.scene, args: this.cur.args };
  }

  reset(): void {
    this.cur = DEFAULT_BASE;
    this.base = null;
    this.startMs = 0;
    this.buf.fill(0);
  }

  private expire(nowMs: number): void {
    if (this.cur.ms === 0) return;
    const end = this.startMs + this.cur.ms;
    if (nowMs < end) return;
    this.cur = this.base ?? DEFAULT_BASE;
    this.startMs = end;
  }
}
