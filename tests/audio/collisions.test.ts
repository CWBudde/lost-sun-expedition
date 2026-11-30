import { describe, expect, test } from 'vitest';
import { hitGain, soundForPhys } from '../../src/audio/collisions';
import type { HitKind, PhysEvent } from '../../src/core/events';

const hit = (kind: HitKind, speed = 1500, x = 100): PhysEvent => ({
  type: 'hit',
  step: 0,
  element: null,
  kind,
  speed,
  x,
  y: 500,
});

describe('soundForPhys', () => {
  test('hit kinds map to cues', () => {
    expect(soundForPhys(hit('wall'))?.cue).toBe('sfx.ball.wall');
    expect(soundForPhys(hit('rubber'))?.cue).toBe('sfx.ball.rubber');
    expect(soundForPhys(hit('metal'))?.cue).toBe('sfx.ball.metal');
    expect(soundForPhys(hit('ball'))?.cue).toBe('sfx.ball.ball');
    const flip = soundForPhys(hit('flipper'));
    expect(flip?.cue).toBe('sfx.ball.rubber');
    expect(flip?.rate).toBeLessThan(1);
    for (const k of ['bumper', 'sling', 'standup', 'drop', 'kickback'] as const) {
      expect(soundForPhys(hit(k))).toBeNull();
    }
  });

  test('hits carry the gain curve and x for panning', () => {
    const r = soundForPhys(hit('wall', 1500, 321));
    expect(r?.gain).toBeCloseTo((1500 / 3000) ** 1.3, 10);
    expect(r?.x).toBe(321);
  });

  test('gain curve clamps to 0.05..1', () => {
    expect(hitGain(0)).toBe(0.05);
    expect(hitGain(10)).toBe(0.05);
    expect(hitGain(3000)).toBe(1);
    expect(hitGain(9000)).toBe(1);
    expect(hitGain(2000)).toBeCloseTo((2000 / 3000) ** 1.3, 10);
    expect(hitGain(1000)).toBeLessThan(hitGain(2000));
  });

  test('flipper movement', () => {
    const up = soundForPhys({ type: 'flipperMoved', step: 0, id: 'el.flipper.l', phase: 'up' });
    expect(up).toMatchObject({ cue: 'sfx.flipper.up', pan: -0.4 });
    const down = soundForPhys({ type: 'flipperMoved', step: 0, id: 'el.flipper.r', phase: 'down' });
    expect(down).toMatchObject({ cue: 'sfx.flipper.down', pan: 0.4 });
    expect(soundForPhys({ type: 'flipperMoved', step: 0, id: 'el.flipper.l', phase: 'stop' })).toBeNull();
  });

  test('launch plays the plunger release scaled by speed', () => {
    const slow = soundForPhys({ type: 'launched', step: 0, ball: 1, speed: 1000 });
    const fast = soundForPhys({ type: 'launched', step: 0, ball: 1, speed: 4000 });
    expect(slow?.cue).toBe('sfx.plunger.release');
    expect(slow?.gain ?? 0).toBeLessThan(fast?.gain ?? 0);
    expect(fast?.gain).toBe(1);
  });

  test('other events are silent', () => {
    expect(soundForPhys({ type: 'drained', step: 0, ball: 1 })).toBeNull();
    expect(soundForPhys({ type: 'switch', step: 0, id: 'sw.x', closed: true, ball: 1 })).toBeNull();
  });
});
