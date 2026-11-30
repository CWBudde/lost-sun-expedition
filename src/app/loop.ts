import { DT } from '../core/units';

/** Never simulate more than this many steps per frame: after a stall the game slows down instead. */
const MAX_STEPS = 200;

export interface LoopHooks {
  /** Advance the simulation by one fixed step; `first` is true for the first step of a frame. */
  step(first: boolean): void;
  /** Draw after the steps of this frame. `nowMs` is the frame timestamp. */
  frame(nowMs: number, steps: number): void;
}

export interface Loop {
  setPaused(p: boolean): void;
  isPaused(): boolean;
  /** Run exactly one step while paused. */
  stepOnce(): void;
  stop(): void;
}

/** Fixed-timestep loop on requestAnimationFrame with a time accumulator. */
export function startLoop(hooks: LoopHooks): Loop {
  let last = performance.now();
  let acc = 0;
  let paused = false;
  let raf = 0;
  let single = 0;

  const tick = (now: number): void => {
    raf = requestAnimationFrame(tick);
    const elapsed = Math.min(0.1, (now - last) / 1000);
    last = now;
    let steps = 0;
    if (paused) {
      steps = single;
      single = 0;
      acc = 0;
    } else {
      acc += elapsed;
      steps = Math.min(MAX_STEPS, Math.floor(acc / DT));
      acc -= steps * DT;
      if (acc > DT * MAX_STEPS) acc = 0;
    }
    for (let i = 0; i < steps; i++) hooks.step(i === 0);
    hooks.frame(now, steps);
  };
  raf = requestAnimationFrame(tick);

  return {
    setPaused(p) {
      paused = p;
    },
    isPaused: () => paused,
    stepOnce() {
      single++;
    },
    stop() {
      cancelAnimationFrame(raf);
    },
  };
}
