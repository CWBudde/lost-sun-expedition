import { describe, expect, test } from 'vitest';
import { STEP_HZ } from '../../src/core/units';
import { createWorld } from '../../src/physics/world';
import { expedition } from '../../src/table/tables/expedition';

/** Rolls a ball into the Rope Bridge ramp entrance and reports whether it came round the U-turn onto the wire rail. */
function makesRamp(speed: number, angleDeg: number): boolean {
  const w = createWorld(expedition);
  const a = (angleDeg * Math.PI) / 180;
  w.addBall(160, 600, speed * Math.cos(a), speed * Math.sin(a));
  for (let i = 0; i < 4 * STEP_HZ; i++) {
    w.step([]);
    for (const e of w.drainEvents())
      if (e.type === 'switch' && e.id === 'sw.ramp.made' && e.closed) return true;
  }
  return false;
}

describe('Rope Bridge ramp', () => {
  test('a firm shot up the entrance comes round the U-turn onto the wire rail', () => {
    const shots = [2800, 3200, 3600, 4200].flatMap((v) => [93, 95, 97].map((deg) => makesRamp(v, deg)));
    expect(shots.filter(Boolean).length).toBeGreaterThanOrEqual(11);
  });

  test('a weak shot rolls back out', () => {
    expect(makesRamp(900, 95)).toBe(false);
  });
});
