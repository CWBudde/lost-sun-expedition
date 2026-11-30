import { describe, expect, test } from 'vitest';
import type { PhysCommand } from '../../src/core/events';
import { createRng } from '../../src/core/rng';
import { STEP_HZ } from '../../src/core/units';
import { createWorld } from '../../src/physics/world';
import { expedition } from '../../src/table/tables/expedition';

describe('expedition layout', () => {
  test('ids are unique and every lamp and switch id is well formed', () => {
    const ids = expedition.elements.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const e of expedition.elements) {
      if ('switch' in e && e.switch) expect(e.switch.startsWith('sw.')).toBe(true);
      if ('lamp' in e && e.lamp) expect(/^(lamp|gi|flash)\./.test(e.lamp)).toBe(true);
    }
  });

  test('a medium or strong plunge is stopped by the loop gate and falls into a top lane', () => {
    for (const power of [0.3, 0.5, 0.7, 0.85, 1]) {
      const w = createWorld(expedition);
      let lane = '';
      for (let i = 0; i < 6 * STEP_HZ && !lane; i++) {
        w.step(
          i === 0
            ? [{ type: 'spawnBall', at: 'spawn.plunger' }]
            : i === 1000
              ? [{ type: 'launch', power }]
              : [],
        );
        for (const e of w.drainEvents())
          if (e.type === 'switch' && e.closed && e.id.startsWith('sw.top.')) lane = e.id;
      }
      expect(lane, `power ${power}`).not.toBe('');
    }
  });

  test('autoplay reaches every switch and never leaves a ball stuck', () => {
    const seen = new Set<string>();
    const stuck: string[] = [];
    for (let seed = 1; seed <= 40; seed++) {
      const w = createWorld(expedition);
      const rng = createRng(seed);
      w.step([
        { type: 'spawnBall', at: 'spawn.plunger' },
        { type: 'setKickback', id: 'el.kickback', armed: true },
      ]);
      let lastX = 0;
      let lastY = 0;
      let lastMove = 0;
      let done = false;
      for (let i = 1; i < 45 * STEP_HZ && !done; i++) {
        const cmds: PhysCommand[] = [];
        if (i === 1000) cmds.push({ type: 'launch', power: rng.range(0.3, 1) });
        const b = w.snapshot().balls[0];
        if (i % 40 === 0 && b) {
          // A crude player: flip when the ball comes down near a flipper, with timing jitter.
          const low = b.y < 215 && b.vy < 200;
          cmds.push({ type: 'flipper', id: 'el.flipper.l', on: low && b.x < 242 && rng.next() > 0.3 });
          cmds.push({ type: 'flipper', id: 'el.flipper.r', on: low && b.x >= 242 && rng.next() > 0.3 });
        }
        w.step(cmds);
        for (const e of w.drainEvents()) {
          if (e.type === 'switch' && e.closed) seen.add(e.id);
          if (e.type === 'spinner') seen.add(e.sw);
          if (e.type === 'captured') w.step([{ type: 'kick', device: e.device }]);
          if (e.type === 'drained') done = true;
        }
        if (b && i > 1200) {
          expect(Number.isFinite(b.x + b.y)).toBe(true);
          if (Math.hypot(b.x - lastX, b.y - lastY) > 3) {
            lastX = b.x;
            lastY = b.y;
            lastMove = i;
          } else if (i - lastMove > 5 * STEP_HZ) {
            stuck.push(`seed ${seed}: ${b.x.toFixed(0)},${b.y.toFixed(0)} layer ${b.layer}`);
            done = true;
          }
        }
      }
    }
    expect(stuck).toEqual([]);
    const switches = expedition.elements.flatMap((e) =>
      e.kind === 'dropBank' ? e.targets.map((t) => t.switch) : 'switch' in e && e.switch ? [e.switch] : [],
    );
    expect(switches.filter((s) => !seen.has(s))).toEqual([]);
  });
});
